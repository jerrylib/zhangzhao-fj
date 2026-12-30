import { computed, ref } from 'vue'
import {
  GraduationCap, LayoutDashboard,
  BriefcaseBusiness,
  Building2,
  Tags,
  MapPin,
  Gift,
  UsersRound,
  ContactRound,
  ShieldCheck,
  ScrollText,
} from '@lucide/vue'
import { ElMessage } from 'element-plus'

export const sections = {
  overview: { title: '工作台', single: '工作台', icon: LayoutDashboard, group: '概览' },
  jobs: { title: '岗位管理', single: '岗位', icon: BriefcaseBusiness, group: '招聘管理' },
  training: { title: '培训报名', single: '培训班', icon: GraduationCap, group: '招聘管理' },
  companies: { title: '公司管理', single: '公司', icon: Building2, group: '招聘管理' },
  users: { title: '用户管理', single: '用户', icon: ContactRound, group: '招聘管理' },
  categories: { title: '职位分类', single: '分类', icon: Tags, group: '基础资料' },
  areas: { title: '行政区域', single: '区域', icon: MapPin, group: '基础资料' },
  benefits: { title: '福利标签', single: '福利', icon: Gift, group: '基础资料' },
  staff: { title: '管理员', single: '管理员', icon: UsersRound, group: '系统设置' },
  roles: { title: '角色权限', single: '角色', icon: ShieldCheck, group: '系统设置' },
  audit: { title: '操作日志', single: '日志', icon: ScrollText, group: '系统设置' },
}
export type Page = keyof typeof sections
export const keys = Object.keys(sections) as Page[]
export const groups = [...new Set(keys.map((k) => sections[k].group))]
export const statusNames: Record<string, string> = {
  draft: '草稿',
  pending: '待审核',
  published: '已发布',
  rejected: '已驳回',
  closed: '已下架',
  suspended: '已停用',
  verified: '已认证',
}
export const workTypes: Record<string, string> = {
  full_time: '全职',
  part_time: '兼职',
  temporary: '短期',
  intern: '实习',
}
export const units: Record<string, string> = {
  negotiable: '面议',
  month: '月',
  day: '天',
  hour: '小时',
  piece: '件',
}
export const states: Partial<Record<Page, string[]>> = {
  companies: ['pending', 'verified', 'rejected', 'suspended'],
  jobs: ['draft', 'pending', 'published', 'closed', 'rejected', 'suspended'],
}
export const readOnly = ['audit', 'staff', 'roles', 'overview']
export type Row = Record<string, any>
export const userPhone = (row: Row) => row.phone || (row.phone_suffix ? '仅有尾号 ' + row.phone_suffix : '未绑定')
export type Options = Record<string, Row[]>
export interface Me {
  id: string
  name: string
  login: string
  roles: string[]
  root: boolean
  permissions: Partial<Record<Page, 'read' | 'manage'>>
}
export const me = ref<Me>()
export const allowed = computed(() => keys.filter((k) => k === 'training' ? me.value?.root : me.value?.permissions[k]))
export const canWrite = (k: Page) => me.value?.permissions[k] === 'manage'
export const stamp = (value: string) =>
  value
    ? new Date(value).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—'
export async function call<T = Row>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    '/api/v1/admin/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-ZZ-Admin': '1' },
          body: JSON.stringify(body),
        },
  )
  const payload = await r.json().catch(() => null)
  if (!r.ok || !payload) {
    if (r.status === 401 && path !== 'login') {
      me.value = undefined
      location.hash = '/login'
    }
    if (r.status === 403) window.dispatchEvent(new Event('access-changed'))
    throw new Error(payload?.message || '后台服务暂时不可用，请稍后重试')
  }
  return payload
}
export function message(e: unknown) {
  ElMessage.error(e instanceof Error ? e.message : '操作失败，请重试')
}
export async function identity() {
  me.value = await call<Me>('me')
  return me.value
}
