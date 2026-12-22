import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException,
  Post, Req, Res, UnauthorizedException,
} from '@nestjs/common'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Request, Response } from 'express'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { AdminStore, hashPassword, verify } from './admin/admin.store'

const options = {
  httpOnly: true, sameSite: 'strict' as const, path: '/api/v1/auth',
  secure: process.env.NODE_ENV === 'production',
}
const sessionAge = 7 * 86400000
const deviceAge = 180 * 86400000
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const phone = /^1[3-9]\d{9}$/
const credentials = z.object({
  account: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{2,19}$/),
  secret: z.string().min(10).max(128),
})
const login = z.discriminatedUnion('mode', [
  credentials.extend({ mode: z.literal('register') }),
  credentials.extend({
    mode: z.literal('password'),
    account: z.string().trim().toLowerCase().regex(/^(?:[a-z][a-z0-9_]{2,19}|1[3-9]\d{9})$/),
  }),
  z.object({ mode: z.literal('phone'), account: z.string().regex(phone), secret: z.string().regex(/^\d{4}$/) }),
])

// Separate browser credentials prevent a second phone login overwriting the first.
const deviceCookie = (phoneKey: string) => 'zz_device_' + phoneKey.slice(0, 16)
function token(req: Request, name: string) {
  const match = req.headers.cookie?.match(new RegExp('(?:^|; *)' + name + '=([a-f0-9]{64})(?:;|$)'))
  return match ? digest(match[1]) : null
}

export function checkWrite(req: Request) {
  if (!req.is('application/json') || req.headers['x-zz-member'] !== '1') throw new ForbiddenException()
}

export async function currentMember(db: PoolClient, req: Request) {
  const key = token(req, 'zz_member')
  if (!key) return null
  const { rows } = await db.query(`
    SELECT u.id, m.login, m.phone_suffix, m.phone_key FROM "zz-member-session" s
    JOIN "zz-member" m ON m.user_id=s.user_id JOIN "zz-user" u ON u.id=m.user_id
    WHERE s.digest=$1 AND s.expires_at>now() AND u.state='active'`, [key])
  return rows[0] ?? null
}

function profile(row: { login: string | null; phone_suffix: string | null } | null) {
  return { user: row ? { name: row.login, suffix: row.phone_suffix } : null }
}

@Controller('auth')
export class MemberController {
  private readonly key: string

  constructor(private readonly store: AdminStore) {
    const dir = dirname(process.env.ADMIN_PASSWORD_FILE || process.env.PGPASSWORD_FILE || '')
    this.key = readFileSync(join(dir, 'member_key'), 'utf8').trim()
    if (!/^[a-f0-9]{64}$/.test(this.key)) throw new Error('Invalid member_key')
  }

  // Commit counters independently so a rejected login cannot roll them back.
  private async limit(req: Request, account: string) {
    const ip = req.headers['x-real-ip'] || req.ip
    const allowed = await this.store.transaction(async db => {
      await db.query('DELETE FROM "zz-login-limit" WHERE expires_at<=now()')
      for (const [key, max] of [['ip:' + ip, 100], ['account:' + account, 12]] as const) {
        const { rows } = await db.query(`
          INSERT INTO "zz-login-limit"(bucket,attempts,expires_at) VALUES($1,1,now()+interval '5 minutes')
          ON CONFLICT(bucket) DO UPDATE SET attempts="zz-login-limit".attempts+1 RETURNING attempts`,
          [digest(key)])
        if (rows[0].attempts > max) return false
      }
      return true
    })
    if (!allowed) throw new HttpException('尝试过于频繁，请 5 分钟后重试', 429)
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  status(@Req() req: Request) {
    return this.store.transaction(async db => profile(await currentMember(db, req)))
  }

  @Post('logout')
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    checkWrite(req)
    return this.store.transaction(async db => {
      if (z.object({ forget: z.boolean().optional() }).parse(body).forget) {
        const member = await currentMember(db, req)
        if (member?.login && member.phone_key) {
          const name = deviceCookie(member.phone_key)
          await db.query(`UPDATE "zz-member" SET device_expires=now()
            WHERE user_id=$1 AND device_digest=$2`, [member.id, token(req, name)])
          res.clearCookie(name, options)
        }
      }
      await db.query('DELETE FROM "zz-member-session" WHERE digest=$1', [token(req, 'zz_member')])
      res.clearCookie('zz_member', options)
      return profile(null)
    })
  }

  @Post('setup')
  async setup(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    checkWrite(req)
    const data = credentials.safeParse(body)
    if (!data.success) throw new BadRequestException('请检查账号格式，密码至少 10 位')
    const session = randomBytes(32).toString('hex')
    const result = await this.store.transaction(async db => {
      const member = await currentMember(db, req)
      if (!member) throw new UnauthorizedException('请重新登录')
      const updated = await db.query(`
        UPDATE "zz-member" SET login=$1 WHERE user_id=$2 AND login IS NULL RETURNING *`,
        [data.data.account, member.id])
      if (!updated.rowCount) throw new BadRequestException('已设置账号和密码')
      await db.query('UPDATE "zz-user" SET password_hash=$1 WHERE id=$2',
        [await hashPassword(data.data.secret), member.id])
      await db.query('DELETE FROM "zz-member-session" WHERE user_id=$1', [member.id])
      await this.issue(db, req, member.id, session)
      return profile(updated.rows[0])
    })
    res.cookie('zz_member', session, { ...options, maxAge: sessionAge })
    return result
  }

  private async issue(db: PoolClient, req: Request, id: string, session: string) {
    await db.query('DELETE FROM "zz-member-session" WHERE digest=$1 OR expires_at<=now()', [token(req, 'zz_member')])
    await db.query(`INSERT INTO "zz-member-session"(digest,user_id,expires_at)
      VALUES($1,$2,now()+interval '7 days')`, [digest(session), id])
    await db.query('UPDATE "zz-user" SET last_login_at=now() WHERE id=$1', [id])
  }

  @Post('login')
  @Header('Cache-Control', 'private, no-store')
  async signIn(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    checkWrite(req)
    const data = login.safeParse(body)
    if (!data.success) throw new BadRequestException('请检查账号、密码或手机尾号格式')
    const { account, secret, mode } = data.data
    // A suffix is not proof of phone ownership. Never populate verified identities.
    const phoneKey = phone.test(account) ? createHmac('sha256', this.key).update(account).digest('hex') : null
    await this.limit(req, phoneKey ?? account)
    if (mode === 'phone' && secret !== account.slice(-4)) throw new BadRequestException('手机尾号不正确')
    const session = randomBytes(32).toString('hex')
    const device = randomBytes(32).toString('hex')
    const member = await this.store.transaction(async db => {
      const { rows } = await db.query(`
        SELECT m.*, u.password_hash, u.state, m.device_expires>now() AS trusted
        FROM "zz-member" m JOIN "zz-user" u ON m.user_id=u.id
        WHERE m.phone_key=$1 OR m.login=$2 FOR UPDATE OF m`, [phoneKey, account])
      let row = rows[0]
      if (mode === 'password') {
        if (!await verify(secret, row?.password_hash) || row?.state !== 'active')
          throw new UnauthorizedException('账号或密码错误，或账号已停用')
      } else if (mode === 'phone' && row) {
        if (!row.trusted || row.device_digest !== token(req, deviceCookie(row.phone_key)) || row.state !== 'active')
          throw new UnauthorizedException('该号码已注册，请在原浏览器登录，或使用账号密码登录')
      } else {
        if (row) throw new BadRequestException('账号已被使用')
        const name = mode === 'register' ? account : null
        const suffix = phoneKey ? account.slice(-4) : null
        const user = await db.query('INSERT INTO "zz-user"(nickname,password_hash) VALUES($1,$2) RETURNING id',
          [name || '用户' + suffix, name ? await hashPassword(secret) : null])
        const created = await db.query(`
          INSERT INTO "zz-member"(user_id,login,phone_key,phone_suffix,device_digest,device_expires)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
          [user.rows[0].id, name, phoneKey, suffix, phoneKey ? digest(device) : null,
            phoneKey ? new Date(Date.now()+deviceAge) : null])
        row = created.rows[0]
      }
      if (row.phone_key && rows.length > 0) {
        await db.query(`UPDATE "zz-member" SET device_digest=$1, device_expires=$2 WHERE user_id=$3`,
          [digest(device), new Date(Date.now()+deviceAge), row.user_id])
      }
      await this.issue(db, req, row.user_id, session)
      return row
    })
    if (member.phone_key) res.cookie(deviceCookie(member.phone_key), device, { ...options, maxAge: deviceAge })
    res.cookie('zz_member', session, { ...options, maxAge: sessionAge })
    return profile(member)
  }
}
