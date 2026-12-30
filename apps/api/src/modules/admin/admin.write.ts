import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { changeUser } from './admin.users'
import {
  Admin,
  audit,
  Grants,
  hashPassword,
  loginName,
  newPassword,
  Page,
  pages,
  restricted,
} from './admin.store'

const uuid = z.uuid()
const name = z.string().trim().min(1, '请填写名称')
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null)
const ids = z
  .array(uuid)
  .max(100)
  .transform((list) => [...new Set(list)])
const location = { city_id: uuid, area_id: uuid.nullish(), address: text(300) }
const company = z.object({
  ...location,
  name: name.max(160),
  credit_code: text(18),
  industry: text(80),
  size_band: text(40),
  intro: text(20000),
  state: z.enum(['pending', 'verified', 'rejected', 'suspended']),
})
const money = z
  .union([z.number(), z.string().regex(/^\d+(\.\d{1,2})?$/)])
  .nullish()
  .transform((v) => (v == null ? null : Math.round(Number(v) * 100)))
  .pipe(z.number().int().min(0).max(2147483647).nullable())
const job = z.object({
  ...location,
  name: name.max(120),
  company_id: uuid,
  category_id: uuid,
  benefit_ids: ids.default([]),
  description: name.max(30000),
  education: text(40),
  experience_months: z.number().int().min(0).max(1200).nullish(),
  salary_min: money,
  salary_max: money,
  salary_unit: z.enum(['negotiable', 'month', 'day', 'hour', 'piece']),
  work_type: z.enum(['full_time', 'part_time', 'intern', 'temporary']),
  state: z.enum(['draft', 'pending', 'published', 'rejected', 'closed', 'suspended']),
  expires_at: z.iso.datetime({ offset: true }).nullish(),
})
const area = z.object({ name: name.max(80), code: name.max(12), city_id: uuid, parent_id: uuid.nullish() })
const category = z.object({
  name: name.max(80),
  code: name.max(50),
  sort_order: z.number().int().min(0).max(999999),
  enabled: z.boolean(),
})
const staff = z.object({
  name: name.max(80),
  login: loginName,
  enabled: z.boolean(),
  password: newPassword.optional(),
  role_ids: ids,
})
const role = z.object({
  name: name.max(60),
  enabled: z.boolean(),
  pages: z.record(z.string(), z.enum(['read', 'manage'])),
})

// Only schema-parsed keys and fixed table names are passed to this helper.
async function save(db: PoolClient, table: string, id: string | undefined, fields: Record<string, unknown>) {
  const keys = Object.keys(fields)
  const values = Object.values(fields)
  const placeholders = keys.map((_, i) => '$' + (i + 1))
  const sql = id
    ? 'UPDATE "' +
      table +
      '" SET ' +
      keys.map((k, i) => k + '=' + placeholders[i]).join(',') +
      ' WHERE id=$' +
      (values.length + 1)
    : 'INSERT INTO "' + table + '" (' + keys.join(',') + ') VALUES (' + placeholders.join(',') + ')'
  const {
    rows: [row],
  } = await db.query(sql + ' RETURNING id', id ? [...values, id] : values)
  if (!row) throw new NotFoundException('记录不存在')
  return row.id as string
}

async function saveStaff(db: PoolClient, id: string | undefined, body: unknown) {
  const b = staff.parse(body)
  if (!b.role_ids.length) throw new BadRequestException('请至少分配一个角色')
  const password_hash = b.password ? await hashPassword(b.password) : null
  if (id) {
    const {
      rows: [current],
    } = await db.query('SELECT role,user_id FROM "zz-staff" WHERE id=$1 FOR UPDATE', [id])
    if (!current || current.role === 'super_admin') throw new ForbiddenException('超级管理员受保护')
    await db.query('UPDATE "zz-user" SET nickname=$1 WHERE id=$2', [b.name, current.user_id])
    await save(db, 'zz-staff', id, {
      login: b.login,
      enabled: b.enabled,
      ...(password_hash ? { password_hash } : {}),
    })
    await db.query('DELETE FROM "zz-staff-role" WHERE staff_id=$1', [id])
    if (!b.enabled || password_hash) await db.query('DELETE FROM "zz-admin-session" WHERE staff_id=$1', [id])
  } else {
    if (!password_hash) throw new BadRequestException('请设置初始密码')
    const user_id = await save(db, 'zz-user', undefined, { nickname: b.name })
    id = await save(db, 'zz-staff', undefined, {
      login: b.login,
      enabled: b.enabled,
      role: 'operator',
      user_id,
      password_hash,
    })
  }
  await db.query('INSERT INTO "zz-staff-role"(staff_id,role_id) SELECT $1,unnest($2::uuid[])', [
    id,
    b.role_ids,
  ])
  return id
}

async function saveJob(db: PoolClient, me: Admin, id: string | undefined, body: unknown) {
  const { name: title, benefit_ids, ...b } = job.parse(body)
  if (b.salary_unit === 'negotiable') b.salary_min = b.salary_max = null
  else if (b.salary_min == null || b.salary_max == null || b.salary_min > b.salary_max)
    throw new BadRequestException('请填写有效的薪资上下限')
  const {
    rows: [old],
  } = id
    ? await db.query('SELECT company_id,published_at FROM "zz-job" WHERE id=$1 FOR UPDATE', [id])
    : { rows: [] }
  if (id && !old) throw new NotFoundException()
  if (old && b.company_id !== old.company_id) throw new BadRequestException('岗位所属公司不能变更')
  if (b.state === 'published') {
    const { rowCount } = await db.query(
      `SELECT 1 FROM "zz-company" c, "zz-job-category" k, "zz-city" t
      WHERE c.id=$1 AND k.id=$2 AND t.id=$3 AND c.state='verified' AND k.enabled AND t.enabled`,
      [b.company_id, b.category_id, b.city_id],
    )
    if (!rowCount) throw new BadRequestException('发布前需确认企业已认证，职位分类和城市已启用')
    if (b.expires_at && Date.parse(b.expires_at) <= Date.now())
      throw new BadRequestException('截止时间应晚于当前时间')
  }
  const jobId = await save(db, 'zz-job', id, {
    ...b,
    title,
    ...(!id ? { staff_publisher_id: me.id } : {}),
    ...(!old?.published_at && b.state === 'published' ? { published_at: new Date() } : {}),
  })
  await db.query('DELETE FROM "zz-job-benefit" WHERE job_id=$1', [jobId])
  await db.query('INSERT INTO "zz-job-benefit"(job_id,benefit_id) SELECT $1,unnest($2::uuid[])', [
    jobId,
    benefit_ids,
  ])
  return jobId
}

export async function writePage(db: PoolClient, me: Admin, page: Page, body: unknown) {
  const { id } = z.object({ id: uuid.optional() }).parse(body)
  let key: string
  switch (page) {
    case 'users':
      return changeUser(db, me, body)
    case 'staff':
      if (!me.root) throw new ForbiddenException()
      key = await saveStaff(db, id, body)
      break
    case 'roles': {
      if (!me.root) throw new ForbiddenException()
      const b = role.parse(body)
      const grants: Grants = {}
      for (const p of pages) if (b.pages[p]) grants[p] = restricted.has(p) ? 'read' : b.pages[p]
      if (!Object.keys(grants).length) throw new BadRequestException('请至少选择一个页面')
      if (b.name === '超级管理员') throw new BadRequestException('请使用其他角色名称')
      key = await save(db, 'zz-role', id, { ...b, pages: grants })
      break
    }
    case 'jobs':
      key = await saveJob(db, me, id, body)
      break
    case 'companies':
      key = await save(db, 'zz-company', id, company.parse(body))
      break
    case 'categories':
      key = await save(db, 'zz-job-category', id, category.parse(body))
      break
    case 'benefits':
      key = await save(db, 'zz-benefit', id, z.object({ name: name.max(60) }).parse(body))
      break
    case 'areas': {
      const a = area.parse(body)
      if (a.parent_id) {
        const parent = await db.query(
          `SELECT 1 FROM "zz-area" WHERE id=$1 AND city_id=$2 AND level='district'`,
          [a.parent_id, a.city_id],
        )
        if (!parent.rowCount || id === a.parent_id) throw new BadRequestException('上级必须是本市的其他区县')
        if (id && (await db.query('SELECT 1 FROM "zz-area" WHERE parent_id=$1 LIMIT 1', [id])).rowCount)
          throw new BadRequestException('存在下属街道，不能调整为街道')
      }
      key = await save(db, 'zz-area', id, { ...a, level: a.parent_id ? 'town' : 'district' })
      break
    }
    default:
      throw new ForbiddenException()
  }
  await audit(db, me, page, key, id ? '更新' : '新增', (body as { name: string }).name)
  return { id: key }
}
