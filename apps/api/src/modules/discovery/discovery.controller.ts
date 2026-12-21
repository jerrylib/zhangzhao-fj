import {
  BadRequestException, Controller, Get, Logger, NotFoundException, OnModuleDestroy,
  Param, Query, ServiceUnavailableException,
} from '@nestjs/common'
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'

const workTypes = ['full_time', 'part_time', 'intern', 'temporary']
const pageSize = 12
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

function pageNumber(value: unknown) {
  const page = Number(parameter(value) || 1)
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new BadRequestException('无效的页码')
  return page
}

function parameter(value: unknown, allowed?: string[]) {
  if (value == null || value === '') return ''
  if (typeof value !== 'string' || value.length > 100 || value.includes('\0') ||
      (allowed && !allowed.includes(value))) throw new BadRequestException('无效的筛选条件')
  return value.trim()
}

function id(value: unknown) {
  const key = parameter(value)
  if (key && !uuid.test(key)) {
    throw new BadRequestException('无效的地区或分类')
  }
  return key || null
}

// Lists and direct links share the same public visibility rules.
export const visibleFrom = `    FROM "zz-job" j
    JOIN "zz-city" city ON city.id = j.city_id AND city.enabled
    JOIN "zz-company" c ON c.id = j.company_id AND c.state = 'verified'
    JOIN "zz-job-category" k ON k.id = j.category_id AND k.enabled
    LEFT JOIN "zz-area" a ON a.id = j.area_id
    WHERE j.state = 'published' AND j.published_at <= now()
      AND (j.expires_at IS NULL OR j.expires_at > now())`

const visibleJobs = `
    SELECT j.id, j.title, j.description, j.work_type, j.salary_unit, j.salary_min, j.salary_max,
           j.experience_months, j.education, j.published_at, j.refreshed_at,
           city.name AS city, k.name AS category,
           c.id AS company_id, c.name AS company, c.industry, c.size_band, c.intro, a.name AS area,
           EXISTS (SELECT 1 FROM "zz-job-pin" p WHERE p.job_id = j.id
             AND p.cancelled_at IS NULL AND p.starts_at <= now() AND p.ends_at > now()) AS pinned
    ${visibleFrom}`

const source = `
  WITH visible AS (
    ${visibleJobs}
      AND j.city_id = $1
      AND ($2::uuid IS NULL OR a.id = $2 OR a.parent_id = $2)
      AND ($3::uuid IS NULL OR j.category_id = $3)
      AND ($4::text = '' OR j.work_type = $4)
      AND (strpos(lower(c.name),lower($5)) > 0 OR strpos(lower(j.title),lower($5)) > 0)
  )`

const benefits = `ARRAY(SELECT b.name FROM "zz-job-benefit" jb JOIN "zz-benefit" b ON b.id = jb.benefit_id
                       WHERE jb.job_id = v.id ORDER BY b.name) AS benefits`

const jobs = `
  SELECT id, title, description, work_type, salary_unit, salary_min, salary_max,
         experience_months, education, published_at, company_id, company, industry, area, pinned,
         ${benefits}
  FROM visible v
  ORDER BY CASE WHEN $6 = 'recommended' THEN pinned END DESC,
           CASE WHEN $6 = 'recommended' THEN coalesce(refreshed_at,published_at) END DESC,
           published_at DESC, id DESC LIMIT $7 OFFSET $8`

const companies = `
  SELECT company_id AS id, company, industry, size_band, intro, count(*)::int AS openings,
         (array_agg(DISTINCT title ORDER BY title))[1:5] AS titles
  FROM visible GROUP BY company_id, company, industry, size_band, intro
  ORDER BY CASE WHEN $6 = 'recommended' THEN count(*) END DESC, max(published_at) DESC,
           company_id LIMIT $7 OFFSET $8`

@Controller('discovery')
export class DiscoveryController implements OnModuleDestroy {
  private readonly logger = new Logger(DiscoveryController.name)
  private readonly pool = new Pool({
    max: 5,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
    password: process.env.PGPASSWORD_FILE
      ? () => readFileSync(process.env.PGPASSWORD_FILE!, 'utf8').trim()
      : process.env.PGPASSWORD,
  }).on('error', () => this.logger.warn('PostgreSQL connection interrupted'))

  async onModuleDestroy() {
    await this.pool.end()
  }

  private async detail(key: string, sql: string, pagination: number[] = []) {
    if (!uuid.test(key)) throw new NotFoundException('招聘信息不存在或已下架')
    try {
      const { rows } = await this.pool.query(sql, [key, ...pagination])
      if (!rows.length) throw new NotFoundException('招聘信息不存在或已下架')
      return rows[0]
    } catch (err) {
      if (err instanceof NotFoundException) throw err
      this.logger.error('Discovery detail query failed', err instanceof Error ? err.stack : undefined)
      throw new ServiceUnavailableException('暂时无法获取招聘信息')
    }
  }

  @Get('jobs/:id')
  job(@Param('id') key: string) {
    return this.detail(key, `
      WITH visible AS (${visibleJobs} AND j.id = $1)
      SELECT id, title, description, work_type, salary_unit, salary_min, salary_max,
             experience_months, education, published_at, city, area, category,
             company_id, company, industry, size_band, ${benefits}
      FROM visible v`)
  }

  @Get('companies/:id')
  async company(@Param('id') key: string, @Query('page') value: unknown) {
    const page = pageNumber(value)
    const company = await this.detail(key, `
      WITH visible AS (${visibleJobs} AND c.id = $1),
      positions AS (
        SELECT id, title, city, area, salary_unit, salary_min, salary_max, work_type, education, experience_months
        FROM visible
        ORDER BY pinned DESC, coalesce(refreshed_at, published_at) DESC, id DESC
        LIMIT $2 OFFSET $3
      )
      SELECT company_id AS id, company, industry, size_band, intro,
             (SELECT count(*)::int FROM visible) AS openings,
             ARRAY(SELECT row_to_json(p) FROM positions p) AS jobs
      FROM visible LIMIT 1`, [pageSize, (page - 1) * pageSize])
    if (!company.jobs.length) throw new NotFoundException('该页暂无职位')
    return { ...company, page, hasMore: page * pageSize < company.openings }
  }

  @Get()
  async list(@Query() params: Record<string, unknown>) {
    const city = parameter(params.city) || 'fuzhou'
    const mode = parameter(params.mode, ['jobs', 'companies']) || 'jobs'
    const sort = parameter(params.sort, ['recommended', 'latest']) || 'recommended'
    const page = pageNumber(params.page)
    const filters = [id(params.area), id(params.category), parameter(params.type, workTypes), parameter(params.q)]
    try {
      const { rows: cities } = await this.pool.query<{id:string, slug:string, name:string}>(
        'SELECT id, slug, name FROM "zz-city" WHERE enabled ORDER BY code')
      const site = cities.find(row => row.slug === city)
      if (!site) throw new NotFoundException('该城市尚未开通')
      const [areas, categories, result] = await Promise.all([
        this.pool.query('SELECT id, name FROM "zz-area" WHERE city_id = $1 AND parent_id IS NULL ORDER BY name', [site.id]),
        this.pool.query('SELECT id, name FROM "zz-job-category" WHERE enabled ORDER BY sort_order, name'),
        this.pool.query(source + (mode === 'companies' ? companies : jobs),
          [site.id, ...filters, sort, pageSize + 1, (page - 1) * pageSize]),
      ])
      return {
        site, cities, areas: areas.rows, categories: categories.rows, workTypes,
        mode, page, hasMore: result.rows.length > pageSize, items: result.rows.slice(0, pageSize),
      }
    } catch (err) {
      if (err instanceof NotFoundException) throw err
      this.logger.error('Discovery query failed', err instanceof Error ? err.stack : undefined)
      throw new ServiceUnavailableException('暂时无法获取招聘信息')
    }
  }
}
