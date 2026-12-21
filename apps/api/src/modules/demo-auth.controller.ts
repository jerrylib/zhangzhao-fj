import { BadRequestException, Body, Controller, Get, Post, Req, Res, UnauthorizedException } from '@nestjs/common'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { hashPassword, verify } from './admin/admin.store'

const login = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('phone'), account: z.string().regex(/^1[3-9]\d{9}$/), secret: z.literal('9527') }),
  z.object({ mode: z.literal('password'), account: z.string().trim().toLowerCase().max(32), secret: z.string().min(8).max(128) }),
])
const setup = z.object({
  account: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{2,19}$/),
  secret: z.string().min(8).max(128),
})
const cookie = 'zz_demo'
const options = { httpOnly: true, sameSite: 'strict' as const, path: '/api/v1/auth' }
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
function session(req: Request) {
  return digest(req.headers.cookie?.match(/(?:^|;\s*)zz_demo=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
}

// Only registered for local development. Never bind simulated identities to production users.
@Controller('auth')
export class DemoAuthController {
  private db: DatabaseSync

  constructor() {
    const dir = join(process.cwd(), '.demo-auth')
    mkdirSync(dir, { recursive: true })
    this.db = new DatabaseSync(join(dir, 'users.sqlite'))
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users(phone TEXT PRIMARY KEY, name TEXT UNIQUE, hash TEXT);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, phone TEXT REFERENCES users(phone), expires INTEGER);
    `)
  }

  onModuleDestroy() { this.db.close() }

  private current(req: Request) {
    return this.db.prepare('SELECT users.phone,name FROM users JOIN sessions USING(phone) WHERE id=? AND expires>?')
      .get(session(req), Date.now())
  }

  @Get()
  status(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store')
    const user = this.current(req)
    return { user: user ? { name: user.name, suffix: String(user.phone).slice(-4) } : null }
  }

  @Post(':action')
  async change(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    if (!req.is('application/json') || req.headers['x-demo-auth'] !== '1') throw new BadRequestException()
    const action = req.params.action
    if (action === 'logout') {
      this.db.prepare('DELETE FROM sessions WHERE id=?').run(session(req))
      res.clearCookie(cookie, options)
      return { user: null }
    }
    if (action === 'setup') {
      const input = setup.safeParse(body)
      if (!input.success) throw new BadRequestException('请检查账号格式和密码长度')
      const hash = await hashPassword(input.data.secret)
      const user = this.current(req)
      if (!user) throw new UnauthorizedException('请重新登录')
      const result = this.db.prepare('UPDATE OR IGNORE users SET name=?,hash=? WHERE phone=? AND hash IS NULL')
        .run(input.data.account, hash, user.phone!)
      if (!result.changes) throw new BadRequestException('账号已被使用或已设置密码')
      return this.status(req, res)
    }
    const input = login.safeParse(body)
    if (action !== 'login' || !input.success) throw new BadRequestException('请检查账号、密码或验证码')
    const { mode, account, secret } = input.data
    let phone = account
    if (mode === 'phone') {
      this.db.prepare('INSERT OR IGNORE INTO users(phone) VALUES(?)').run(phone)
    } else {
      const row = this.db.prepare('SELECT phone,hash FROM users WHERE name=? OR phone=?').get(account, account)
      if (!await verify(secret, row?.hash as string | undefined)) throw new UnauthorizedException('账号或密码错误')
      phone = String(row!.phone)
    }
    const token = randomBytes(32).toString('hex')
    const maxAge = 7 * 86400000
    this.db.prepare('DELETE FROM sessions WHERE id=? OR expires<=?').run(session(req), Date.now())
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), phone, Date.now() + maxAge)
    res.cookie(cookie, token, { ...options, maxAge })
    const row = this.db.prepare('SELECT name FROM users WHERE phone=?').get(phone)!
    return { user: { name: row.name, suffix: phone.slice(-4) } }
  }
}
