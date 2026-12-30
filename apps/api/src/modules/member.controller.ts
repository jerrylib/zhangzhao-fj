import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpException,
  Post, Req, Res, UnauthorizedException,
} from '@nestjs/common'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import type { Request, Response } from 'express'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { AdminStore, hashPassword, verify } from './admin/admin.store'
import { MemberSms } from './member-sms'
import { MemberPhones } from './member-phones'
import { memberLogin } from './member-account'

const options = {
  httpOnly: true, sameSite: 'strict' as const, path: '/api/v1/auth',
  secure: process.env.NODE_ENV === 'production',
}
const sessionAge = 7 * 86400000
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const phone = /^1[3-9]\d{9}$/
const credentials = z.object({
  account: memberLogin,
  secret: z.string().min(10).max(128),
})
const login = z.discriminatedUnion('mode', [
  credentials.extend({
    mode: z.literal('password'),
    account: z.string().trim().toLowerCase().regex(/^(?:[a-z][a-z0-9_]{2,19}|1[3-9]\d{9})$/),
  }),
  z.object({ mode: z.literal('phone'), account: z.string().regex(phone), secret: z.string().regex(/^\d{6}$/) }),
])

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
    SELECT u.id, m.login, m.phone_suffix FROM "zz-member-session" s
    JOIN "zz-member" m ON m.user_id=s.user_id JOIN "zz-user" u ON u.id=m.user_id
    WHERE s.digest=$1 AND s.expires_at>now() AND u.state='active'
      AND m.login IS NOT NULL AND u.password_hash IS NOT NULL`, [key])
  return rows[0] ?? null
}

function profile(row: { login: string | null; phone_suffix: string | null } | null) {
  return { user: row ? { name: row.login, suffix: row.phone_suffix } : null }
}

@Controller('auth')
export class MemberController {
  constructor(private readonly store: AdminStore, private readonly sms: MemberSms, private readonly phones: MemberPhones) {}

  // Commit counters independently so a rejected login cannot roll them back.
  private async limit(req: Request, account: string, sending = false) {
    const ip = req.headers['x-real-ip'] || req.ip
    const buckets = sending
      ? [['sms-ip:' + ip, 20], ['sms-phone:' + account, 5]] as const
      : [['ip:' + ip, 100], ['account:' + account, 12]] as const
    const allowed = await this.store.transaction(async db => {
      await db.query('DELETE FROM "zz-login-limit" WHERE expires_at<=now()')
      for (const [key, max] of buckets) {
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
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    checkWrite(req)
    await this.store.transaction(db =>
      db.query('DELETE FROM "zz-member-session" WHERE digest=$1', [token(req, 'zz_member')]))
    res.clearCookie('zz_member', options)
    return profile(null)
  }

  @Get('training/defaults')
  @Header('Cache-Control', 'private, no-store')
  enrollmentDefaults(@Req() req: Request) {
    return this.store.transaction(async db => {
      const member = await currentMember(db, req)
      if (!member) throw new UnauthorizedException('请先登录')
      const numbers = await this.phones.verifiedNumbers(db, [member.id])
      return { name: member.login, contact: numbers.get(member.id) ?? null }
    })
  }

  @Post('code')
  @Header('Cache-Control', 'private, no-store')
  async sendCode(@Req() req: Request, @Body() body: unknown) {
    checkWrite(req)
    const input = z.object({ account: z.string().regex(phone) }).safeParse(body)
    if (!input.success) throw new BadRequestException('请输入正确的 11 位手机号')
    const { account } = input.data
    const key = this.phones.phoneKey(account)
    await this.limit(req, key, true)
    const code = randomInt(1000000).toString().padStart(6, '0')
    const hash = this.phones.codeDigest(key, code)
    await this.store.transaction(async db => {
      await db.query('DELETE FROM "zz-member-code" WHERE expires_at<=now()')
      const sent = await db.query(`
        INSERT INTO "zz-member-code"(phone_key,phone_suffix,code_digest,expires_at)
        VALUES($1,$2,$3,now()+interval '5 minutes')
        ON CONFLICT(phone_key) DO UPDATE SET code_digest=$3,setup_digest=NULL,phone_ciphertext=NULL,
          attempts=0,sent_at=now(),expires_at=EXCLUDED.expires_at
        WHERE "zz-member-code".sent_at <= now()-interval '60 seconds'`,
        [key, account.slice(-4), hash])
      if (!sent.rowCount) throw new HttpException('请在上次发送 60 秒后重试', 429)
    })
    try {
      return await this.sms.send(account, code)
    } catch (error) {
      await this.store.transaction(db =>
        db.query('DELETE FROM "zz-member-code" WHERE phone_key=$1 AND code_digest=$2', [key, hash]))
      throw error
    }
  }

  @Post('setup')
  @Header('Cache-Control', 'private, no-store')
  async setup(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    checkWrite(req)
    const input = credentials.extend({ setupToken: z.string().regex(/^[a-f0-9]{64}$/) }).safeParse(body)
    if (!input.success) throw new BadRequestException('请检查验证信息、用户名和密码格式')
    const { account, secret, setupToken } = input.data
    const session = randomBytes(32).toString('hex')
    const result = await this.store.transaction(async db => {
      // Roll back consumption on a username conflict so the user can try another name.
      const { rows: [proof] } = await db.query(`
        SELECT phone_key,phone_suffix,phone_ciphertext FROM "zz-member-code"
        WHERE setup_digest=$1 AND expires_at>now() FOR UPDATE`, [digest(setupToken)])
      if (!proof) throw new UnauthorizedException('验证已失效，请重新获取验证码')
      await db.query('UPDATE "zz-member-code" SET setup_digest=NULL,phone_ciphertext=NULL WHERE phone_key=$1',
        [proof.phone_key])
      const { rows: [user] } = await db.query(
        'INSERT INTO "zz-user"(nickname,password_hash) VALUES($1,$2) RETURNING id',
        [account, await hashPassword(secret)])
      const { rows: [member] } = await db.query(`
        INSERT INTO "zz-member"(user_id,login,sms_key,phone_suffix,phone_ciphertext) VALUES($1,$2,$3,$4,$5)
        RETURNING login,phone_suffix`, [user.id, account, proof.phone_key, proof.phone_suffix, proof.phone_ciphertext])
      await this.issue(db, req, user.id, session)
      return profile(member)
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
    if (!data.success) throw new BadRequestException('请检查手机号、验证码或用户名和密码格式')
    const { account, secret, mode } = data.data
    const key = phone.test(account) ? this.phones.phoneKey(account) : null
    await this.limit(req, key ?? account)
    const session = randomBytes(32).toString('hex')
    const result = await this.store.transaction(async db => {
      if (mode === 'phone' && key) {
        // Return instead of throwing on mismatch to commit the failed attempt.
        const { rows: [code] } = await db.query(`
          UPDATE "zz-member-code" SET attempts=attempts+1
          WHERE phone_key=$1 AND code_digest IS NOT NULL AND expires_at>now() AND attempts<5
          RETURNING code_digest=$2 AS valid`, [key, this.phones.codeDigest(key, secret)])
        if (!code?.valid) return null
        const { rows: [member] } = await db.query(`
          SELECT m.user_id,m.login,m.phone_suffix,u.state FROM "zz-member" m
          JOIN "zz-user" u ON u.id=m.user_id WHERE m.sms_key=$1 FOR UPDATE OF m,u`, [key])
        if (!member) {
          const setupToken = randomBytes(32).toString('hex')
          await db.query(`
            UPDATE "zz-member-code" SET code_digest=NULL,setup_digest=$2,phone_ciphertext=$3,
              expires_at=now()+interval '10 minutes'
            WHERE phone_key=$1`, [key, digest(setupToken), this.phones.encryptPhone(account, key)])
          return { user: null, setupToken }
        }
        await db.query('UPDATE "zz-member-code" SET code_digest=NULL WHERE phone_key=$1', [key])
        if (member.state !== 'active') return null
        await db.query('UPDATE "zz-member" SET phone_ciphertext=$1 WHERE user_id=$2',
          [this.phones.encryptPhone(account, key), member.user_id])
        await this.issue(db, req, member.user_id, session)
        return profile(member)
      }

      // A verified number takes precedence over a legacy unverified password alias.
      const { rows: [member] } = await db.query(`
        SELECT m.user_id,m.login,m.phone_suffix,u.password_hash,u.state
        FROM "zz-member" m JOIN "zz-user" u ON m.user_id=u.id
        WHERE m.login IS NOT NULL AND (m.sms_key=$1 OR m.phone_key=$1 OR m.login=$2)
        ORDER BY m.sms_key IS NOT NULL DESC LIMIT 1 FOR UPDATE OF m,u`, [key, account])
      if (!await verify(secret, member?.password_hash) || member?.state !== 'active')
        throw new UnauthorizedException('用户名或手机号与密码不匹配，或账号已停用')
      if (key) {
        await db.query('UPDATE "zz-member" SET phone_ciphertext=$1 WHERE user_id=$2 AND sms_key=$3',
          [this.phones.encryptPhone(account, key), member.user_id, key])
      }
      await this.issue(db, req, member.user_id, session)
      return profile(member)
    })
    if (!result) throw new UnauthorizedException('验证码错误、已失效或账号已停用')
    if (result.user) res.cookie('zz_member', session, { ...options, maxAge: sessionAge })
    return result
  }
}
