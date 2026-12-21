export const workLabels = { full_time: '全职工作', part_time: '兼职工作', intern: '实习岗位', temporary: '短期用工' }
export type WorkType = keyof typeof workLabels

export interface Pay {
  salary_min?: number | null
  salary_max?: number | null
  salary_unit?: string
}

export interface Position extends Pay {
  id: string
  title: string
  city: string
  area: string | null
  education: string | null
  experience_months: number | null
  work_type: WorkType
}

interface Profile {
  company: string
  industry: string | null
  size_band: string | null
  intro: string | null
}

export interface JobDetail extends Position, Omit<Profile, 'intro'> {
  company_id: string
  category: string
  published_at: string
  description: string
  benefits: string[]
}

export interface CompanyDetail extends Profile {
  id: string
  openings: number
  jobs: Position[]
  page: number
  hasMore: boolean
}

export function salary(row: Pay) {
  const unit = ({month:'月',day:'天',hour:'小时',piece:'件'} as Record<string,string>)[row.salary_unit || '']
  if (!unit || row.salary_min == null || row.salary_max == null) return '薪资面议'
  const low = row.salary_min / 100
  const high = row.salary_max / 100
  return (low === high ? low : low + '–' + high) + ' 元/' + unit
}

export function experience(months: number | null) {
  if (!months) return '经验不限'
  return months % 12 ? months + ' 个月经验' : months / 12 + ' 年经验'
}
