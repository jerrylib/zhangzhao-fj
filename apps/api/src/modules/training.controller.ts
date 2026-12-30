import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, NotFoundException, Post, Req, UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { AdminStore } from './admin/admin.store'
import { currentMember, checkWrite } from './member.controller'

const courseFields = z.object({
  title: z.string().trim().min(1).max(80),
  fee: z.number().int().min(0).max(999999),
  location: z.string().trim().min(1).max(150),
  schedule: z.string().trim().min(1).max(150),
  summary: z.string().trim().min(1).max(1000),
})
const courseId = z.number().int().positive().max(2147483647)

@Controller()
export class TrainingController {
  constructor(private readonly store: AdminStore) {}

  @Get('auth/training')
  @Header('Cache-Control', 'private, no-store')
  training(@Req() req: Request) {
    return this.store.transaction(async db => {
      const member = await currentMember(db, req)
      const { rows } = await db.query(`
        SELECT c.*, EXISTS(SELECT 1 FROM "zz-enrollment" e
          WHERE e.course_id=c.id AND e.user_id=$1) AS enrolled
        FROM "zz-course" c ORDER BY c.id DESC`, [member?.id])
      return { signedIn: !!member, courses: rows }
    })
  }

  @Post('auth/training/enroll')
  enroll(@Req() req: Request, @Body() body: unknown) {
    checkWrite(req)
    return this.store.transaction(async db => {
      const member = await currentMember(db, req)
      if (!member) throw new UnauthorizedException('请先登录')
      const input = z.object({
        course: courseId,
        account: z.string().max(20).optional(),
        name: z.string().trim().min(1).max(40),
        contact: z.string().trim().regex(/^1[3-9]\d{9}$/),
      }).strict().safeParse(body)
      if (!input.success) throw new BadRequestException('请填写姓名和有效手机号')
      if (input.data.account !== undefined && input.data.account !== member.login)
        throw new UnauthorizedException('账号已切换，请重新报名')
      const { course, name, contact } = input.data
      const found = await db.query('SELECT id FROM "zz-course" WHERE id=$1 FOR KEY SHARE', [course])
      if (!found.rowCount) throw new NotFoundException('培训班不存在')
      const result = await db.query(`
        INSERT INTO "zz-enrollment"(course_id,user_id,name,contact)
        VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [course, member.id, name, contact])
      if (!result.rowCount) throw new ConflictException('你已报名该培训班')
      return { success: true }
    })
  }

  private manage<T>(req: Request, run: (db: PoolClient) => Promise<T>) {
    if (req.method !== 'GET' && req.headers['x-zz-admin'] !== '1') throw new ForbiddenException()
    return this.store.transaction(async db => {
      if (!(await this.store.current(db, req)).root) throw new ForbiddenException()
      return run(db)
    })
  }

  @Post('admin/training/save')
  saveCourse(@Req() req: Request, @Body() body: unknown) {
    return this.manage(req, async db => {
      const input = courseFields.extend({ id: courseId.optional() }).strict().safeParse(body)
      if (!input.success) throw new BadRequestException('请填写完整开班信息，费用须为 0 至 999999 的整数')
      const { id, title, fee, location, schedule, summary } = input.data
      const values = [title, fee, location, schedule, summary]
      const result = id === undefined
        ? await db.query('INSERT INTO "zz-course"(title,fee,location,schedule,summary) VALUES($1,$2,$3,$4,$5) RETURNING id', values)
        : await db.query('UPDATE "zz-course" SET title=$1,fee=$2,location=$3,schedule=$4,summary=$5 WHERE id=$6 RETURNING id', [...values,id])
      if (!result.rowCount) throw new NotFoundException('培训班不存在')
      return result.rows[0]
    })
  }

  @Post('admin/training/delete')
  deleteCourse(@Req() req: Request, @Body() body: unknown) {
    return this.manage(req, async db => {
      const { id } = z.object({ id: courseId }).parse(body)
      const result = await db.query(`
        DELETE FROM "zz-course" WHERE id=$1 AND NOT EXISTS
        (SELECT 1 FROM "zz-enrollment" WHERE course_id=$1)`, [id])
      if (!result.rowCount) {
        if ((await db.query('SELECT 1 FROM "zz-course" WHERE id=$1', [id])).rowCount)
          throw new ConflictException('已有学员报名，无法删除培训班')
        throw new NotFoundException('培训班不存在')
      }
      return { success: true }
    })
  }

  @Get('admin/training')
  @Header('Cache-Control', 'private, no-store')
  roster(@Req() req: Request) {
    return this.manage(req, async db => (await db.query(`
      SELECT c.*, COALESCE(json_agg(json_build_object(
        'name', e.name, 'contact', e.contact, 'created', floor(extract(epoch FROM e.created_at)*1000),
        'account', m.login, 'suffix', m.phone_suffix
      ) ORDER BY e.created_at DESC) FILTER (WHERE e.user_id IS NOT NULL), '[]') AS people
      FROM "zz-course" c LEFT JOIN "zz-enrollment" e ON e.course_id=c.id
      LEFT JOIN "zz-member" m ON m.user_id=e.user_id
      GROUP BY c.id ORDER BY c.id DESC`)).rows)
  }
}
