import type { PoolClient } from 'pg'
import { z } from 'zod'
import type { Admin, Page } from './admin.store'
import { visibleUsers } from './admin.users'
import type { MemberPhones } from '../member-phones'

const lists = {
  users: `SELECT u.id,u.nickname AS name,m.login,m.phone_suffix,u.state='active' AS enabled,
    u.last_login_at,u.created_at,u.updated_at ${visibleUsers}`,
  jobs: `SELECT j.id,j.title AS name,j.state,j.company_id,c.name AS company,j.city_id,ct.name AS city,j.area_id,
    j.category_id,k.name AS category,j.work_type,j.education,j.experience_months,j.salary_unit,
    j.salary_min/100.0 AS salary_min,j.salary_max/100.0 AS salary_max,j.description,j.address,j.expires_at,j.updated_at,
    ARRAY(SELECT benefit_id FROM "zz-job-benefit" WHERE job_id=j.id) AS benefit_ids
    FROM "zz-job" j JOIN "zz-company" c ON c.id=j.company_id JOIN "zz-job-category" k ON k.id=j.category_id
    JOIN "zz-city" ct ON ct.id=j.city_id`,
  companies: `SELECT c.id,c.name,c.state,c.industry,c.credit_code,c.city_id,c.area_id,c.size_band,c.address,c.intro,
    ct.name AS city,c.updated_at,(SELECT count(*) FROM "zz-job" j WHERE j.company_id=c.id)::int AS jobs
    FROM "zz-company" c JOIN "zz-city" ct ON ct.id=c.city_id`,
  categories: 'SELECT id,name,code,sort_order,enabled,updated_at FROM "zz-job-category"',
  areas: `SELECT a.id,a.name,a.code,a.level,a.city_id,ct.name AS city,a.parent_id,p.name AS parent,a.updated_at
    FROM "zz-area" a JOIN "zz-city" ct ON a.city_id=ct.id LEFT JOIN "zz-area" p ON a.parent_id=p.id`,
  benefits: 'SELECT id,name,updated_at FROM "zz-benefit"',
  staff: `SELECT s.id,s.login,s.role='super_admin' AS root,u.nickname AS name,s.enabled,u.last_login_at,s.updated_at,
    ARRAY(SELECT role_id FROM "zz-staff-role" WHERE staff_id=s.id) AS role_ids,
    ARRAY(SELECT r.name FROM "zz-role" r JOIN "zz-staff-role" sr ON sr.role_id=r.id WHERE sr.staff_id=s.id ORDER BY r.name) AS roles
    FROM "zz-staff" s JOIN "zz-user" u ON u.id=s.user_id WHERE s.login IS NOT NULL`,
  roles: `SELECT r.id,r.name,r.pages,r.enabled,r.updated_at,
    (SELECT count(*)::int FROM "zz-staff-role" sr WHERE sr.role_id=r.id) AS members FROM "zz-role" r`,
  audit: `SELECT a.id,a.action,a.target_type,a.target_id,a.details->>'name' AS name,
    s.login AS actor,a.created_at AS updated_at FROM "zz-audit-log" a JOIN "zz-staff" s ON a.staff_id=s.id`,
}

export async function options(db: PoolClient, page: Page) {
  const result: Record<string, unknown[]> = {}
  async function load(key: string, sql: string) {
    result[key] = (await db.query(sql)).rows
  }
  if (['jobs', 'companies', 'areas'].includes(page)) {
    await load('cities', 'SELECT id,name FROM "zz-city" WHERE enabled ORDER BY code')
    await load('areas', 'SELECT id,name,city_id,level FROM "zz-area" ORDER BY code')
  }
  if (page === 'jobs') {
    await load('companies', 'SELECT id,name,state FROM "zz-company" ORDER BY name')
    await load('categories', 'SELECT id,name,enabled FROM "zz-job-category" ORDER BY sort_order,name')
    await load('benefits', 'SELECT id,name FROM "zz-benefit" ORDER BY name')
  }
  if (page === 'staff') await load('roles', 'SELECT id,name,enabled FROM "zz-role" ORDER BY created_at')
  return result
}

async function dashboard(db: PoolClient, me: Admin) {
  const metrics = (
    await db.query(`SELECT
    (SELECT count(*)::int FROM "zz-company") AS companies,
    (SELECT count(*)::int FROM "zz-company" WHERE state='pending') AS pending,
    (SELECT count(*)::int FROM "zz-job") AS jobs,
    (SELECT count(*)::int FROM "zz-job" j JOIN "zz-company" c ON j.company_id=c.id
      JOIN "zz-job-category" k ON k.id=j.category_id JOIN "zz-city" t ON t.id=j.city_id
      WHERE j.state='published' AND c.state='verified' AND k.enabled AND t.enabled AND j.published_at<=now()
        AND (j.expires_at IS NULL OR j.expires_at>now())) AS published`)
  ).rows[0]
  const rows = me.permissions.audit
    ? (await db.query(lists.audit + ' ORDER BY a.created_at DESC LIMIT 6')).rows
    : []
  return { metrics, rows }
}

export async function readPage(db: PoolClient, me: Admin, page: Page, params: unknown, phones: MemberPhones) {
  if (page === 'overview') return dashboard(db, me)
  const { q, state, n } = z
    .object({
      q: z.string().trim().max(100).default(''),
      state: z.string().max(40).default(''),
      n: z.coerce.number().int().min(1).max(100000).default(1),
    })
    .parse(params)
  const column =
    page === 'jobs' || page === 'companies'
      ? 'state'
      : page === 'users' || page === 'staff' || page === 'roles' || page === 'categories'
        ? 'enabled::text'
        : 'NULL::text'
  const more = {
    jobs: 'company',
    users: 'login,phone_suffix',
    staff: 'login',
    audit: 'actor',
    categories: 'code',
    areas: 'code',
    companies: 'industry',
    roles: 'name',
    benefits: 'name',
  }[page]
  const sql = `WITH entries AS (${lists[page]}), matches AS (
      SELECT * FROM entries WHERE strpos(lower(concat_ws(' ',name,${more})),lower($1))>0
        AND ($2::text='' OR ${column}=$2)
    ) SELECT count(*)::int AS total, COALESCE((SELECT json_agg(t) FROM
      (SELECT * FROM matches ORDER BY updated_at DESC,id LIMIT 12 OFFSET $3) t),'[]') AS rows FROM matches`
  const {
    rows: [result],
  } = await db.query(sql, [q, state, (n - 1) * 12])
  if (page === 'users') {
    const numbers = await phones.verifiedNumbers(db, result.rows.map((row: { id: string }) => row.id))
    for (const row of result.rows) row.phone = numbers.get(row.id) ?? null
  }
  const choices =
    me.permissions[page] === 'manage' || ['jobs', 'companies', 'areas'].includes(page)
      ? await options(db, page)
      : {}
  if (page === 'jobs' && me.permissions.jobs !== 'manage') {
    const companyIds = new Set(result.rows.map((item: { company_id: string }) => item.company_id))
    choices.companies = choices.companies.filter((c) => companyIds.has((c as { id: string }).id))
  }
  return { ...result, options: choices }
}
