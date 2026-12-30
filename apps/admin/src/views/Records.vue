<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Plus, ChevronLeft, ChevronRight, RotateCw, PencilLine, Phone, Eye, LockKeyhole, CircleCheck, Clock3, CircleX, CircleMinus, FilePenLine } from '@lucide/vue'
import {
  call,
  canWrite,
  sections,
  states,
  statusNames,
  units,
  stamp,
  userPhone,
  message,
  type Page,
  type Row,
  type Options,
} from '../core'
import Editor from './Editor.vue'
import RecordImport from './RecordImport.vue'
import JobContacts from './JobContacts.vue'
const contactJob = ref<Row>()
const route = useRoute(),
  router = useRouter()
const page = route.params.page as Page
const section = sections[page]
const write = computed(() => canWrite(page))
const canCreate = computed(() => write.value && page !== 'users')
const changing = ref(false)
const columns: Record<string, Record<string, string>> = {
  users: { name: '昵称', login: '用户名', phone: '手机号码', enabled: '状态', last_login_at: '最近登录' },
  companies: { name: '公司名称', industry: '行业', city: '城市', jobs: '岗位数', state: '认证状态' },
  jobs: { name: '岗位名称', company: '所属公司', category: '分类', salary: '薪资', state: '发布状态' },
  staff: { name: '管理员', login: '登录账号', roles: '角色', last_login_at: '最近登录', enabled: '状态' },
  roles: { name: '角色名称', permissions: '可访问页面', members: '成员数', enabled: '状态' },
  areas: { name: '区域名称', code: '区划代码', city: '城市', parent: '所属区县', level: '级别' },
  categories: { name: '分类名称', code: '分类代码', sort_order: '排序', enabled: '状态' },
  benefits: { name: '福利名称' },
  audit: {
    actor: '操作账号',
    action: '操作',
    target_type: '业务页面',
    name: '对象名称',
    target_id: '对象编号',
  },
}
const pageNum = ref(1),
  keyword = ref(''),
  query = ref(''),
  state = ref('')
const busy = ref(false),
  failure = ref(false),
  options = ref<Options>({}),
  rows = ref<Row[]>([]),
  total = ref(0)
const editing = ref<Row>(),
  viewOnly = ref(false)
let sequence = 0
const booleanState = ['users', 'staff', 'roles', 'categories'].includes(page)
const filtered = computed(() => !!(state.value || query.value))
function show(row: Row = {}, readonly = false) {
  viewOnly.value = readonly
  editing.value = JSON.parse(JSON.stringify(row))
}
async function load(n = 1) {
  const seq = ++sequence
  failure.value = false
  busy.value = true
  try {
    const params = new URLSearchParams({ q: query.value, state: state.value, n: String(n) })
    const result = await call('pages/' + page + '?' + params)
    if (seq !== sequence) return
    const lastPage = Math.max(1, Math.ceil(result.total / 12))
    if (n > lastPage) {
      await load(lastPage)
      return
    }
    rows.value = result.rows
    total.value = result.total
    options.value = result.options
    pageNum.value = n
  } catch (e) {
    if (seq === sequence) {
      failure.value = true
      rows.value = []
      message(e)
    }
  } finally {
    if (seq === sequence) busy.value = false
  }
}
function search() {
  query.value = keyword.value.trim()
  load()
}
function clear() {
  keyword.value = state.value = ''
  search()
}
function display(row: Row, k: string) {
  if (k === 'phone') return userPhone(row)
  if (k === 'roles') return row.root ? '超级管理员' : row.roles.join('、')
  if (k === 'permissions') return Object.keys(row.pages).length + ' 个页面'
  if (k === 'last_login_at') return row[k] ? stamp(row[k]) : '尚未登录'
  if (k === 'target_type') return sections[row[k] as Page]?.title || row[k]
  if (k === 'level') return row.level === 'district' ? '区县' : '街道 / 乡镇'
  if (k === 'salary')
    return row.salary_unit === 'negotiable'
      ? '面议'
      : Number(row.salary_min) + '–' + Number(row.salary_max) + ' 元/' + units[row.salary_unit]
  return row[k] ?? '—'
}
function saved() {
  editing.value = undefined
  if (page === 'users') return load(pageNum.value)
  clear()
}
async function changeUser(row: Row, action: 'status' | 'delete') {
  if (changing.value || busy.value) return
  const remove = action === 'delete'
  const label = remove ? '删除' : row.enabled ? '停用' : '启用'
  const note = remove
    ? '账号将永久关闭，用户名和绑定手机号不能重新注册。已有培训报名将保留。'
    : row.enabled ? '用户将立即退出所有设备，停用期间无法登录。' : '用户可重新登录官网。'
  try {
    await ElMessageBox.confirm(`确定${label}用户「${row.login || row.name}」？${note}`, label + '用户', {
      type: 'warning', confirmButtonText: label, cancelButtonText: '取消',
      confirmButtonClass: remove ? 'el-button--danger' : '',
    })
  } catch { return }
  changing.value = true
  try {
    await call('pages/users', { id: row.id, action, ...(remove ? {} : { enabled: !row.enabled }) })
    ElMessage.success('用户已' + label)
    await load(pageNum.value)
  } catch (e) {
    message(e)
  } finally {
    changing.value = false
  }
}
onMounted(async () => {
  await load()
  if (route.query.new) {
    if (canCreate.value && !failure.value) show()
    await router.replace({ path: route.path })
  }
})
</script>
<template>
  <div class="headline">
    <h1>{{ section.title }}</h1>
    <RecordImport v-if="write && (page === 'jobs' || page === 'companies')" :page="page" :options="options" @saved="saved" />
    <button v-if="canCreate" class="primary" :disabled="busy || failure" @click="show()">
      <Plus />新增{{ section.single }}
    </button>
    <span v-if="!write" class="pill"><Eye />只读</span>
  </div>
  <section class="panel records">
    <form class="toolbar" @submit.prevent="search">
      <span class="input-icon"
        ><Search /><input
          v-model="keyword"
          type="search"
          aria-label="搜索"
          :placeholder="
            page === 'jobs'
              ? '搜索岗位或公司'
              : page === 'users'
                ? '搜索昵称、用户名或手机尾号'
              : page === 'staff'
                ? '搜索姓名或账号'
                : page === 'audit'
                  ? '搜索操作账号或对象'
                  : '搜索' + section.single + '名称'
          "
          maxlength="100"
      /></span>
      <select v-if="states[page] || booleanState" v-model="state" aria-label="筛选状态" @change="search">
        <option value="">全部状态</option>
        <template v-if="booleanState"
          ><option value="true">已启用</option>
          <option value="false">已停用</option></template
        >
        <option v-for="s in states[page]" :key="s" :value="s">{{ statusNames[s] }}</option>
      </select>
      <button class="primary">查询</button>
      <button v-if="filtered" type="button" class="secondary" @click="clear">重置</button>
      <button class="refresh" type="button" aria-label="刷新" @click="load(pageNum)">
        <RotateCw :class="{ spinner: busy }" />
      </button>
    </form>
    <div class="table-scroll">
      <table :class="{ 'job-list': page === 'jobs' }">
        <thead>
          <tr>
            <th v-for="(label, k) in columns[page]" :key="k">{{ label }}</th>
            <th>{{ page === 'users' ? '注册时间' : page === 'audit' ? '操作时间' : '更新时间' }}</th>
            <th v-if="page !== 'audit'">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td v-for="(label, k) in columns[page]" :key="k" :data-label="label" :data-field="k">
              <span v-if="k === 'enabled'" class="pill" :class="{ ok: r.enabled }">
                <CircleCheck v-if="r.enabled" aria-hidden="true" /><CircleMinus v-else aria-hidden="true" />
                {{ r.enabled ? '已启用' : '已停用' }}
              </span>
              <span v-else-if="k === 'state'" class="pill" :class="r.state">
                <CircleCheck v-if="r.state === 'published' || r.state === 'verified'" aria-hidden="true" />
                <Clock3 v-else-if="r.state === 'pending'" aria-hidden="true" />
                <CircleX v-else-if="r.state === 'rejected'" aria-hidden="true" />
                <FilePenLine v-else-if="r.state === 'draft'" aria-hidden="true" />
                <CircleMinus v-else aria-hidden="true" />
                {{ statusNames[r.state] }}
              </span>
              <span v-else-if="k === 'name'" class="strong">{{ r.name }}</span>
              <template v-else>{{ display(r, String(k)) }}</template>
            </td>
            <td class="time" :data-label="page === 'users' ? '注册时间' : page === 'audit' ? '操作时间' : '更新时间'">{{ stamp(page === 'users' ? r.created_at : r.updated_at) }}</td>
            <td v-if="page !== 'audit'" class="row-actions" :class="{ 'user-actions': page === 'users' }">
              <span v-if="r.root" class="quiet"><LockKeyhole />受保护</span>
              <button v-else class="link" :disabled="changing || busy" @click="show(r, !write)">
                <PencilLine v-if="write" /><Eye v-else />{{ write ? '编辑' : '查看' }}
              </button>
              <template v-if="page === 'users' && write">
                <button
                  class="link user-action"
                  :class="r.enabled ? 'disable-user' : 'enable-user'"
                  :disabled="changing || busy"
                  @click="changeUser(r, 'status')"
                >
                  {{ r.enabled ? '停用' : '启用' }}
                </button>
                <button class="link user-action danger" :disabled="changing || busy" @click="changeUser(r, 'delete')">删除</button>
              </template>
              <button v-if="page === 'jobs' && write" class="link job-contact" @click="contactJob = r">
                <Phone />联系方式
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="failure" class="empty">数据加载失败<button class="link" @click="load()">重试</button></div>
    <div v-else-if="!rows.length" class="empty">
      <img v-if="!busy" src="../empty-search.svg" alt="" />
      <strong>{{ busy ? '正在加载…' : filtered ? '没有匹配的记录' : '暂无' + section.single }}</strong>
      <button v-if="filtered" class="link" @click="clear">清空条件</button>
      <button v-else-if="canCreate && !busy" class="link" @click="show()">
        <Plus />新增{{ section.single }}
      </button>
    </div>
    <div v-if="!failure" class="pagination">
      共 {{ total }} 条
      <button :disabled="pageNum <= 1 || busy" aria-label="上一页" @click="load(pageNum - 1)">
        <ChevronLeft />
      </button>
      {{ pageNum }} / {{ Math.max(1, Math.ceil(total / 12)) }}
      <button :disabled="pageNum * 12 >= total || busy" aria-label="下一页" @click="load(pageNum + 1)">
        <ChevronRight />
      </button>
    </div>
  </section>
  <JobContacts v-if="contactJob" :job="contactJob" @close="contactJob = undefined" />
  <Editor
    v-if="editing"
    :page="page"
    :initial="editing"
    :options="options"
    :readonly="viewOnly"
    @close="editing = undefined"
    @saved="saved"
  />
</template>

<style scoped>
.user-actions .link { vertical-align: middle; }
.user-action { margin-left: 16px; }
.enable-user { color: #087a53; }
.disable-user { color: #b45309; }
.danger { color: #c43e31; }
.job-contact { margin-left: 16px; }
@media (max-width: 1180px) {
  .job-contact, .user-action { margin-left: 12px; }
}
</style>
