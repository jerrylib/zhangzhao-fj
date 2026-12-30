import { BadRequestException } from '@nestjs/common'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import type { Admin } from './admin.store'
import { options } from './admin.read'
import { writePage } from './admin.write'

const batch = z.array(z.object({
  row: z.number().int().min(2),
  fields: z.record(z.string(), z.string().trim()),
})).min(1).max(100)

type Choice = { name: string; id: string; city_id?: string; enabled?: boolean }

const commonStates = { 待审核: 'pending', 已驳回: 'rejected', 已停用: 'suspended' }
const companyStates = { ...commonStates, 待认证: 'pending', 已认证: 'verified', 审核通过: 'verified' }
const jobStates = { ...commonStates, 草稿: 'draft', 已发布: 'published', 审核通过: 'published', 已下架: 'closed' }

function match(list: Choice[], label: string, value: string) {
  const hits = list.filter(item => item.name.trim() === value)
  if (!hits.length) throw new BadRequestException(label + '不存在或未启用：' + value)
  if (hits.length > 1) throw new BadRequestException(label + '重名，无法唯一匹配：' + value)
  return hits[0].id
}

function code(map: Record<string, string>, label: string, value: string) {
  if (!Object.hasOwn(map, value)) throw new BadRequestException(label + '应为' + Object.keys(map).join('、'))
  return map[value]
}

export async function importRecords(db: PoolClient, me: Admin, page: 'companies' | 'jobs', body: unknown) {
  const parsed = batch.safeParse(body)
  if (!parsed.success) throw new BadRequestException('请按模板提交 1 至 100 条数据')
  // Serialize company imports so concurrent batches cannot both accept the same name.
  if (page === 'companies') await db.query('LOCK TABLE "zz-company" IN SHARE ROW EXCLUSIVE MODE')
  const lists = await options(db, page) as Record<string, Choice[]>
  const names = new Set<string>()
  if (page === 'companies') {
    const existing = await db.query('SELECT name FROM "zz-company"')
    for (const item of existing.rows) names.add(item.name.trim())
  }
  for (const { row, fields: f } of parsed.data) {
    try {
      const required = page === 'jobs'
        ? ['岗位名称', '公司名称', '职位分类', '城市', '岗位描述']
        : ['公司名称', '城市']
      for (const field of required)
        if (!f[field]) throw new BadRequestException('请填写' + field)
      const city_id = match(lists.cities, '城市', f.城市)
      const location = {
        city_id,
        area_id: f.区域 ? match(lists.areas.filter(a => a.city_id === city_id), '该城市下的区域', f.区域) : null,
        address: f.详细地址,
      }
      if (page === 'companies') {
        if (names.has(f.公司名称)) throw new BadRequestException('公司名称已存在或重复：' + f.公司名称)
        names.add(f.公司名称)
        await writePage(db, me, page, {
          ...location, name: f.公司名称, industry: f.所属行业,
          state: code(companyStates, '审核状态', f.审核状态 || '待审核'),
          credit_code: f.统一社会信用代码, size_band: f.人员规模, intro: f.公司介绍,
        })
        continue
      }
      const salary_unit = code({ 面议: 'negotiable', 月: 'month', 天: 'day', 小时: 'hour', 件: 'piece' },
        '计薪方式', f.计薪方式 || '面议')
      if (salary_unit === 'negotiable' && (f.最低薪资 || f.最高薪资))
        throw new BadRequestException('填写薪资时请选择计薪方式')
      if (f.经验月数 && !/^\d+$/.test(f.经验月数)) throw new BadRequestException('经验月数应为非负整数')
      await writePage(db, me, page, {
        ...location, name: f.岗位名称, description: f.岗位描述,
        state: code(jobStates, '审核状态', f.审核状态 || '草稿'),
        company_id: match(lists.companies, '公司', f.公司名称),
        category_id: match(lists.categories.filter(c => c.enabled), '职位分类', f.职位分类),
        work_type: code({ 全职: 'full_time', 兼职: 'part_time', 短期: 'temporary', 实习: 'intern' },
          '工作类型', f.工作类型 || '全职'),
        salary_unit, salary_min: f.最低薪资 || null, salary_max: f.最高薪资 || null,
        education: f.学历要求, experience_months: f.经验月数 ? Number(f.经验月数) : null,
        benefit_ids: (f.福利 || '').split(/[、,，]/).map(v => v.trim()).filter(Boolean)
          .map(v => match(lists.benefits, '福利', v)),
      })
    } catch (error) {
      const prefix = '第 ' + row + ' 行：'
      if (error instanceof BadRequestException) throw new BadRequestException(prefix + error.message)
      if (error instanceof z.ZodError)
        throw new BadRequestException(prefix + '请检查字段格式或长度：' + error.issues[0].path.join('.'))
      const sql = (error as { code?: string }).code
      if (sql === '23505') throw new BadRequestException(prefix + '信用代码或唯一标识重复')
      if (sql?.startsWith('22') || sql?.startsWith('23'))
        throw new BadRequestException(prefix + '数据格式或关联信息有误')
      throw error
    }
  }
  return { count: parsed.data.length }
}
