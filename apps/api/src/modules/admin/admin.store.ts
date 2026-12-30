import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Request, Response } from 'express'
import { Pool, PoolClient } from 'pg'
import { z } from 'zod'

export const pages = [
  'overview',
  'jobs',
  'companies',
  'users',
  'categories',
  'areas',
  'benefits',
  'staff',
  'roles',
  'audit',
] as const
export type Page = (typeof pages)[number]
export const restricted = new Set<Page>(['overview', 'staff', 'roles', 'audit'])
export type Grants = Partial<Record<Page, 'read' | 'manage'>>
export interface Admin {
  id: string
  login: string
  name: string
  root: boolean
  roles: string[]
  permissions: Grants
}
export const newPassword = z.string().min(10, '密码至少 10 位').max(128)
export const loginName = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.-]{3,48}$/, '账号为 3–48 位字母、数字、点、下划线或短横线')
const cookie = 'zz_staff'
const options = {
  path: '/api/v1/admin',
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.ADMIN_SECURE_COOKIE === 'true',
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
function session(req: Request) {
  return digest(req.headers.cookie?.match(/(?:^|;\s*)zz_staff=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
}
function derive(pass: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(pass, salt, 64, { N: 32768, maxmem: 67108864 }, (err, key) => (err ? reject(err) : resolve(key))),
  )
}
export async function hashPassword(pass: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await derive(pass, salt)).toString('hex')
}
export async function verify(pass: string, hash?: string) {
  const [salt, key] = (hash || '').split(':')
  const test = await derive(pass, salt || '00000000000000000000000000000000')
  return !!key && key.length === 128 && timingSafeEqual(Buffer.from(key, 'hex'), test)
}

@Injectable()
export class AdminStore implements OnModuleDestroy {
  private readonly logger = new Logger('AdminStore')
  private readonly attempts = new Map<string, { until: number; count: number }>()
  private readonly db = new Pool({
    user: process.env.ADMIN_PGUSER || 'zz_admin_api',
    max: 8,
    connectionTimeoutMillis: 4000,
    statement_timeout: 8000,
    password: () =>
      readFileSync(
        process.env.ADMIN_PASSWORD_FILE ||
          join(dirname(process.env.PGPASSWORD_FILE || ''), 'admin_db_password'),
        'utf8',
      ).trim(),
  }).on('error', () => this.logger.warn('Database connection interrupted'))

  async onModuleDestroy() {
    await this.db.end()
  }

  async transaction<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.db.connect().catch(() => {
      throw new ServiceUnavailableException('后台数据库连接失败')
    })
    try {
      await db.query('BEGIN')
      const result = await fn(db)
      await db.query('COMMIT')
      return result
    } catch (e) {
      await db.query('ROLLBACK').catch(() => undefined)
      if (e instanceof HttpException) throw e
      if (e instanceof z.ZodError) {
        const issue = e.issues[0]
        throw new BadRequestException(
          /[\u4e00-\u9fff]/.test(issue.message) ? issue.message : '请检查表单字段：' + issue.path.join('.'),
        )
      }
      const code = (e as { code?: string }).code
      if (code === '23505') throw new ConflictException('账号、代码或唯一标识已存在，请检查')
      if (code === '23503') throw new ConflictException('关联记录不存在或正在使用，请刷新后重试')
      if (code === '23514' || code?.startsWith('22'))
        throw new BadRequestException('数据格式或取值不符合要求')
      this.logger.error('Admin database operation failed: ' + code)
      throw new ServiceUnavailableException('操作未完成，请稍后重试')
    } finally {
      db.release()
    }
  }

  async current(db: PoolClient, req: Request): Promise<Admin> {
    const {
      rows: [staff],
    } = await db.query(
      `
      SELECT s.id,s.login,u.nickname AS name,s.role='super_admin' AS root
      FROM "zz-admin-session" t JOIN "zz-staff" s ON s.id=t.staff_id
      JOIN "zz-user" u ON s.user_id=u.id
      WHERE t.digest=$1 AND t.expires_at>now() AND s.enabled AND u.state='active'`,
      [session(req)],
    )
    if (!staff) throw new UnauthorizedException('请重新登录')
    const { rows: roles } = await db.query<{ name: string; pages: Grants }>(
      `
      SELECT r.name,r.pages FROM "zz-role" r JOIN "zz-staff-role" sr ON r.id=sr.role_id
      WHERE sr.staff_id=$1 AND r.enabled ORDER BY r.name`,
      [staff.id],
    )
    const permissions: Grants = {}
    for (const page of pages) {
      if (staff.root) permissions[page] = ['audit', 'overview'].includes(page) ? 'read' : 'manage'
      else
        for (const role of roles) {
          const access = role.pages[page]
          if (access === 'manage' && !restricted.has(page)) permissions[page] = 'manage'
          else if (access && !permissions[page]) permissions[page] = 'read'
        }
    }
    return { ...staff, roles: staff.root ? ['超级管理员'] : roles.map((r) => r.name), permissions }
  }

  async login(body: unknown, req: Request, res: Response) {
    const { login, password } = z
      .object({ login: loginName, password: z.string().min(1).max(128) })
      .parse(body)
    const now = Date.now()
    for (const [key, a] of this.attempts) if (a.until <= now) this.attempts.delete(key)
    for (const key of ['account:' + login, 'ip:' + req.ip]) {
      const a = this.attempts.get(key) || { until: now + 300000, count: 0 }
      if (++a.count > (key.startsWith('ip:') ? 100 : 10))
        throw new HttpException('尝试次数过多，请稍后重试', 429)
      this.attempts.set(key, a)
    }
    const token = randomBytes(32).toString('hex')
    await this.transaction(async (db) => {
      const {
        rows: [staff],
      } = await db.query(
        `
        SELECT s.id,s.user_id,s.password_hash FROM "zz-staff" s JOIN "zz-user" u ON s.user_id=u.id
        WHERE s.login=$1 AND s.enabled AND u.state='active' FOR UPDATE OF s`,
        [login],
      )
      if (!(await verify(password, staff?.password_hash)))
        throw new UnauthorizedException('账号或密码不正确，或该账号已停用')
      await db.query('DELETE FROM "zz-admin-session" WHERE expires_at<=now() OR digest=$1', [session(req)])
      await db.query(
        `INSERT INTO "zz-admin-session"(staff_id,digest,expires_at) VALUES ($1,$2,now()+interval '8 hours')`,
        [staff.id, digest(token)],
      )
      await db.query('UPDATE "zz-user" SET last_login_at=now() WHERE id=$1', [staff.user_id])
    })
    this.attempts.delete('account:' + login)
    res.cookie(cookie, token, { ...options, maxAge: 8 * 3600000 })
    return { ok: true }
  }

  async logout(req: Request, res: Response) {
    await this.transaction((db) => db.query('DELETE FROM "zz-admin-session" WHERE digest=$1', [session(req)]))
    res.clearCookie(cookie, options)
    return { ok: true }
  }

  async changePassword(req: Request, body: unknown) {
    return this.transaction(async (db) => {
      const me = await this.current(db, req)
      const input = z.object({ old: z.string().max(128), password: newPassword }).parse(body)
      const {
        rows: [staff],
      } = await db.query('SELECT password_hash FROM "zz-staff" WHERE id=$1 FOR UPDATE', [me.id])
      if (!(await verify(input.old, staff.password_hash))) throw new BadRequestException('原密码不正确')
      if (input.old === input.password) throw new BadRequestException('新密码与原密码不能相同')
      await db.query('UPDATE "zz-staff" SET password_hash=$2 WHERE id=$1', [
        me.id,
        await hashPassword(input.password),
      ])
      await db.query('DELETE FROM "zz-admin-session" WHERE staff_id=$1', [me.id])
      await audit(db, me, 'staff', me.id, '修改密码', me.name)
      return { ok: true }
    })
  }
}
export async function audit(db: PoolClient, me: Admin, page: Page, id: string, action: string, name: string) {
  await db.query(
    `INSERT INTO "zz-audit-log"(staff_id,target_type,target_id,action,details)
    VALUES($1,$2,$3,$4,$5)`,
    [me.id, page, id, action, { name }],
  )
}
