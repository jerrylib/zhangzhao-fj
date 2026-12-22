import { visibleFrom } from './discovery/discovery.controller'
import { NotFoundException, Param, ParseUUIDPipe, ConflictException, ForbiddenException, Header } from '@nestjs/common'
import { AdminStore } from './admin/admin.store'
import { BadRequestException, Body, Controller, Get, Post, Req, Res, UnauthorizedException } from '@nestjs/common'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { hashPassword, verify } from './admin/admin.store'

const courseFields = z.object({
  title: z.string().trim().min(1).max(80),
  fee: z.number().int().min(0).max(999999),
  location: z.string().trim().min(1).max(150),
  schedule: z.string().trim().min(1).max(150),
  summary: z.string().trim().min(1).max(1000),
})
const courseId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const qr = z.string().max(43000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/).or(z.literal(''))
const channels = z.object({
  name: z.string().trim().max(30),
  phone: z.string().trim().regex(/^(?:1[3-9]\d{9})?$/),
  qq: z.string().trim().regex(/^(?:[1-9]\d{4,11})?$/),
  wechat: qr,
  workWechat: qr,
})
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
@Controller()
export class DemoAuthController {
  private db: DatabaseSync

  constructor(private readonly admins: AdminStore) {
    const dir = join(process.cwd(), '.demo-auth')
    mkdirSync(dir, { recursive: true })
    this.db = new DatabaseSync(join(dir, 'users.sqlite'))
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users(phone TEXT PRIMARY KEY, name TEXT UNIQUE, hash TEXT);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, phone TEXT REFERENCES users(phone), expires INTEGER);
      CREATE TABLE IF NOT EXISTS job_contacts(
        job TEXT PRIMARY KEY, company TEXT NOT NULL, payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS courses(
        id INTEGER PRIMARY KEY, title TEXT NOT NULL, fee INTEGER NOT NULL CHECK(fee>=0),
        location TEXT NOT NULL, schedule TEXT NOT NULL, summary TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS enrollments(
        course INTEGER REFERENCES courses(id) NOT NULL, owner TEXT REFERENCES users(phone) NOT NULL,
        name TEXT NOT NULL, contact TEXT NOT NULL, created INTEGER NOT NULL,
        PRIMARY KEY(course,owner)
      );
      CREATE TABLE IF NOT EXISTS course_ids(id INTEGER PRIMARY KEY AUTOINCREMENT);
    `)
    // Keep issued IDs after deletion so stale enrollment forms cannot target a new class.
    if (!this.db.prepare('SELECT 1 FROM course_ids LIMIT 1').get()) this.db.exec(`
      BEGIN;
      INSERT OR IGNORE INTO courses VALUES
        (1,'办公软件实务',0,'福州 · 鼓楼区','周六上午 · 4 课时','练习表格统计、文档排版与数据图表制作。'),
        (2,'短视频拍摄与剪辑',399,'福州 · 台江区','周日下午 · 8 课时','从分镜设计到手机剪辑，完成一条短视频作品。'),
        (3,'养老护理基础',0,'福州 · 晋安区','周三下午 · 6 课时','学习日常照护、辅助移位与居家安全知识。'),
        (4,'咖啡制作入门',680,'福州 · 仓山区','周六下午 · 12 课时','练习意式浓缩萃取、奶泡打发和基础拉花。');
      INSERT INTO course_ids SELECT id FROM courses;
      COMMIT;
    `)
  }

  onModuleDestroy() { this.db.close() }

  private current(req: Request) {
    return this.db.prepare('SELECT users.phone,name FROM users JOIN sessions USING(phone) WHERE id=? AND expires>?')
      .get(session(req), Date.now())
  }

  private contact(job: string, company: string): z.infer<typeof channels> {
    const row = this.db.prepare('SELECT payload FROM job_contacts WHERE job=? AND company=?').get(job, company)
    return row ? JSON.parse(String(row.payload)) : { name: '', phone: '', qq: '', wechat: '', workWechat: '' }
  }

  private async managedJob(req: Request, id: string) {
    return this.admins.transaction(async db => {
      const admin = await this.admins.current(db, req)
      if (admin.permissions.jobs !== 'manage') throw new ForbiddenException()
      const { rows } = await db.query('SELECT id,company_id FROM "zz-job" WHERE id=$1', [id])
      if (!rows.length) throw new NotFoundException()
      return rows[0]
    })
  }

  @Get('admin/job-contacts/:id')
  @Header('Cache-Control', 'private, no-store')
  async editContact(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const job = await this.managedJob(req, id)
    return this.contact(job.id, job.company_id)
  }

  @Post('admin/job-contacts/:id')
  async saveContact(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    if (req.headers['x-zz-admin'] !== '1') throw new ForbiddenException()
    const job = await this.managedJob(req, id)
    const input = channels.safeParse(body)
    if (!input.success) throw new BadRequestException('请检查发布者、手机号、QQ 或二维码格式')
    this.db.prepare('INSERT OR REPLACE INTO job_contacts VALUES(?,?,?)')
      .run(job.id, job.company_id, JSON.stringify(input.data))
    return { success: true }
  }

  @Get('auth/jobs/:id/publisher')
  @Header('Cache-Control', 'private, no-store')
  async publisher(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const job = await this.admins.transaction(async db => {
      const { rows } = await db.query(`
        SELECT j.id,j.company_id,j.address,
          (SELECT last_login_at FROM "zz-user" WHERE id=j.publisher_id AND state='active') AS last_login
        ${visibleFrom} AND j.id=$1`, [id])
      if (!rows.length) throw new NotFoundException()
      return rows[0]
    })
    const { name, ...details } = this.contact(job.id, job.company_id)
    return {
      name: name || '招聘负责人', lastLogin: job.last_login,
      contact: this.current(req) ? { ...details, address: job.address } : null,
    }
  }

  @Get('auth/training')
  @Header('Cache-Control', 'private, no-store')
  training(@Req() req: Request) {
    const phone = this.current(req)?.phone ?? null
    const courses = this.db.prepare(`
      SELECT c.*, EXISTS(SELECT 1 FROM enrollments WHERE course=c.id AND owner=?) AS enrolled
      FROM courses c ORDER BY id
    `).all(phone)
    return { phone, courses }
  }

  @Post('auth/training/enroll')
  enroll(@Req() req: Request, @Body() body: unknown) {
    if (!req.is('application/json') || req.headers['x-demo-auth'] !== '1') throw new ForbiddenException()
    const user = this.current(req)
    if (!user) throw new UnauthorizedException('请先登录')
    const input = z.object({
      course: z.number().int().positive(),
      name: z.string().trim().min(1).max(40),
      contact: z.string().trim().regex(/^1[3-9]\d{9}$/),
    }).safeParse(body)
    if (!input.success) throw new BadRequestException('请填写姓名和有效手机号')
    const { course, name, contact } = input.data
    if (!this.db.prepare('SELECT id FROM courses WHERE id=?').get(course))
      throw new BadRequestException('培训班不存在')
    const result = this.db.prepare(`
      INSERT INTO enrollments VALUES(?,?,?,?,?) ON CONFLICT(course,owner) DO NOTHING
    `).run(course, user.phone!, name, contact, Date.now())
    if (!result.changes) throw new ConflictException('你已报名该培训班')
    return { success: true }
  }

  private async requireTrainingAdmin(req: Request) {
    if (req.method !== 'GET' && req.headers['x-zz-admin'] !== '1') throw new ForbiddenException()
    const admin = await this.admins.transaction(db => this.admins.current(db, req))
    if (!admin.root) throw new ForbiddenException()
  }

  @Post('admin/training/save')
  async saveCourse(@Req() req: Request, @Body() body: unknown) {
    await this.requireTrainingAdmin(req)
    const input = courseFields.extend({ id: courseId.optional() }).strict().safeParse(body)
    if (!input.success) throw new BadRequestException('请填写完整开班信息，费用须为 0 至 999999 的整数')
    const { id, title, fee, location, schedule, summary } = input.data
    if (id === undefined) {
      const next = Number(this.db.prepare('INSERT INTO course_ids DEFAULT VALUES').run().lastInsertRowid)
      this.db.prepare('INSERT INTO courses(id,title,fee,location,schedule,summary) VALUES(?,?,?,?,?,?)')
        .run(next, title, fee, location, schedule, summary)
      return { id: next }
    }
    const result = this.db.prepare('UPDATE courses SET title=?,fee=?,location=?,schedule=?,summary=? WHERE id=?')
      .run(title, fee, location, schedule, summary, id)
    if (!result.changes) throw new NotFoundException('培训班不存在')
    return { id }
  }

  @Post('admin/training/delete')
  async deleteCourse(@Req() req: Request, @Body() body: unknown) {
    await this.requireTrainingAdmin(req)
    const input = z.object({ id: courseId }).safeParse(body)
    if (!input.success) throw new BadRequestException('培训班编号无效')
    const { id } = input.data
    const result = this.db.prepare('DELETE FROM courses WHERE id=? AND NOT EXISTS (SELECT 1 FROM enrollments WHERE course=?)').run(id, id)
    if (!result.changes) {
      if (this.db.prepare('SELECT 1 FROM courses WHERE id=?').get(id))
        throw new ConflictException('已有学员报名，无法删除培训班')
      throw new NotFoundException('培训班不存在')
    }
    return { success: true }
  }

  @Get('admin/training')
  @Header('Cache-Control', 'private, no-store')
  async roster(@Req() req: Request) {
    await this.requireTrainingAdmin(req)
    const rows = this.db.prepare(`
      SELECT e.name, e.contact, e.created, u.name AS account, substr(e.owner,-4) AS suffix
      FROM enrollments e JOIN users u ON u.phone=e.owner WHERE course=? ORDER BY created DESC
    `)
    return this.db.prepare('SELECT * FROM courses ORDER BY id').all()
      .map(course => ({ ...course, people: rows.all(course.id!) }))
  }

  @Get('auth')
  status(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store')
    const user = this.current(req)
    return { user: user ? { name: user.name, suffix: String(user.phone).slice(-4) } : null }
  }

  @Post('auth/:action')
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
