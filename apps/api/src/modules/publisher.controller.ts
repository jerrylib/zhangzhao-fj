import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header,
  NotFoundException, Param, ParseUUIDPipe, Post, Req,
} from '@nestjs/common'
import type { Request } from 'express'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { AdminStore } from './admin/admin.store'
import { visibleFrom } from './discovery/discovery.controller'
import { currentMember } from './member.controller'

const qr = z.string().max(43000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/).or(z.literal(''))
const channels = z.object({
  name: z.string().trim().max(30),
  phone: z.string().trim().regex(/^(?:1[3-9]\d{9})?$/),
  qq: z.string().trim().regex(/^(?:[1-9]\d{4,11})?$/),
  wechat: qr,
  workWechat: qr,
})

@Controller()
export class PublisherController {
  constructor(private readonly store: AdminStore) {}

  private async contact(db: PoolClient, job: {id:string; company_id:string}) {
    const { rows } = await db.query('SELECT payload FROM "zz-job-contact" WHERE job_id=$1 AND company_id=$2',
      [job.id, job.company_id])
    return rows[0]?.payload ?? { name: '', phone: '', qq: '', wechat: '', workWechat: '' }
  }

  private async managedJob(db: PoolClient, req: Request, id: string) {
    const admin = await this.store.current(db, req)
    if (admin.permissions.jobs !== 'manage') throw new ForbiddenException()
    const { rows } = await db.query('SELECT id,company_id FROM "zz-job" WHERE id=$1 FOR SHARE', [id])
    if (!rows.length) throw new NotFoundException()
    return rows[0]
  }

  @Get('admin/job-contacts/:id')
  @Header('Cache-Control', 'private, no-store')
  editContact(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.store.transaction(async db => this.contact(db, await this.managedJob(db, req, id)))
  }

  @Post('admin/job-contacts/:id')
  saveContact(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    if (req.headers['x-zz-admin'] !== '1') throw new ForbiddenException()
    return this.store.transaction(async db => {
      const job = await this.managedJob(db, req, id)
      const input = channels.safeParse(body)
      if (!input.success) throw new BadRequestException('请检查发布者、手机号、QQ 或二维码格式')
      await db.query(`
        INSERT INTO "zz-job-contact"(job_id,company_id,payload) VALUES($1,$2,$3)
        ON CONFLICT(job_id) DO UPDATE SET company_id=excluded.company_id,payload=excluded.payload`,
        [job.id, job.company_id, input.data])
      return { success: true }
    })
  }

  @Get('auth/jobs/:id/publisher')
  @Header('Cache-Control', 'private, no-store')
  publisher(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.store.transaction(async db => {
      const { rows } = await db.query(`
        SELECT j.id,j.company_id,j.address,
          (SELECT last_login_at FROM "zz-user" WHERE id=j.publisher_id AND state='active') AS last_login
        ${visibleFrom} AND j.id=$1`, [id])
      const job = rows[0]
      if (!job) throw new NotFoundException()
      const { name, ...details } = await this.contact(db, job)
      return {
        name: name || '招聘负责人', lastLogin: job.last_login,
        contact: await currentMember(db, req) ? { ...details, address: job.address } : null,
      }
    })
  }
}
