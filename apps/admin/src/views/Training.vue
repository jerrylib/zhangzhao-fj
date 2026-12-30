<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElMessageBox, ElTable, ElTableColumn, ElButton, ElSelect, ElOption } from 'element-plus'
import { call, message, stamp } from '../core'
import type { Person } from '../trainingRoster'
type Fields = { title:string; fee:number | null; schedule:string; location:string; summary:string }
type Course = Fields & { id:number; people:Person[] }
const exporting = ref(false)
async function exportRoster(course: Course) {
  exporting.value = true
  try {
    const { downloadRoster } = await import('../trainingRoster')
    await downloadRoster(course.title, course.people)
  } catch (e) { message(e) }
  finally { exporting.value = false }
}
const draft = ref<Fields>({ title:'', fee:0, schedule:'', location:'', summary:'' })
const editing = ref<number>()
const open = ref(false)
const busy = ref(false)
function edit(course?: Course) {
  editing.value = course?.id
  const { title='', fee=0, schedule='', location='', summary='' } = course ?? {}
  draft.value = { title, fee, schedule, location, summary }
  open.value = true
}
async function save() {
  if (busy.value) return
  const { title, schedule, location, summary, fee } = draft.value
  if (![title, schedule, location, summary].every(v => v.trim()) || fee == null || !Number.isInteger(fee))
    return ElMessage.warning('请填写完整开班信息，费用须为整数')
  busy.value = true
  try {
    const result = await call<{id:number}>('training/save', { ...draft.value, id:editing.value })
    id.value = result.id
    open.value = false
    ElMessage.success('开班信息已保存')
    await refresh()
  } catch (e) { message(e) }
  finally { busy.value = false }
}
async function removeCourse(course: Course) {
  if (course.people.length) return ElMessage.warning('已有学员报名，无法删除培训班')
  try {
    await ElMessageBox.confirm('确定删除「' + course.title + '」？删除后无法恢复。', '删除培训班',
      { type:'warning', confirmButtonText:'删除', cancelButtonText:'取消' })
  } catch { return }
  busy.value = true
  try {
    await call('training/delete', { id:course.id })
    ElMessage.success('培训班已删除')
    await refresh()
  } catch (e) { message(e) }
  finally { busy.value = false }
}
const courses = ref<Course[]>([])
const id = ref<number>()
const current = computed(() => courses.value.find(c => c.id === id.value))
const loading = ref(false)
const failed = ref(false)
async function refresh() {
  loading.value = true
  try {
    failed.value = false
    courses.value = await call<Course[]>('training')
    if (!current.value) id.value = courses.value[0]?.id
  } catch (e) {
    failed.value = true
    courses.value = []
    message(e)
  } finally { loading.value = false }
}
onMounted(refresh)
</script>
<template>
  <div class="headline"><h1>培训报名</h1></div>
  <section class="panel training">
    <div class="toolbar-training">
      <ElSelect :disabled="busy || loading" v-model="id" aria-label="选择培训班" style="width:280px" placeholder="选择培训班">
        <ElOption v-for="c in courses" :key="c.id" :value="c.id" :label="c.title + '（' + c.people.length + ' 人）'"/>
      </ElSelect>
      <ElButton type="primary" :disabled="busy || loading" @click="edit()">新增培训班</ElButton>
      <ElButton v-if="current" :disabled="busy || loading" @click="edit(current)">编辑开班信息</ElButton>
      <ElButton v-if="current" type="danger" plain :disabled="busy || loading" @click="removeCourse(current)">删除</ElButton>
      <ElButton :disabled="busy" :loading="loading" @click="refresh">刷新名单</ElButton>
    </div>
    <template v-if="current">
      <h3>{{ current.title }} · {{ current.fee ? '¥' + current.fee : '免费培训' }}</h3>
      <p>上课时间　{{ current.schedule }}</p>
      <p>上课地点　{{ current.location }}</p>
      <p class="summary">课程简介　{{ current.summary }}</p>
      <div class="roster-heading">
        <h4>报名名单（{{ current.people.length }} 人）</h4>
        <ElButton :loading="exporting" :disabled="busy || loading || !current.people.length"
          @click="exportRoster(current)">导出 Excel</ElButton>
      </div>
      <ElTable class="roster" :data="current.people" empty-text="该培训班暂无报名">
        <ElTableColumn prop="name" label="报名姓名" min-width="120" class-name="student"/>
        <ElTableColumn label="登录账号" min-width="150" class-name="login">
          <template #default="{row}">{{ row.account || '手机尾号 ' + row.suffix }}</template>
        </ElTableColumn>
        <ElTableColumn prop="contact" label="联系手机" min-width="150" class-name="contact"/>
        <ElTableColumn label="报名时间" min-width="180" class-name="created">
          <template #default="{row}">{{ stamp(new Date(row.created).toISOString()) }}</template>
        </ElTableColumn>
      </ElTable>
    </template>
    <p v-else-if="!loading">{{ failed ? '加载失败，请刷新重试' : '暂无培训班，请新增培训班' }}</p>
    <ElDialog v-model="open" :title="editing ? '编辑开班信息' : '新增培训班'" width="min(540px, 94vw)"
      :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy">
      <ElForm label-width="90px" :disabled="busy" @submit.prevent="save">
        <ElFormItem label="培训班名称" required><ElInput v-model="draft.title" maxlength="80"/></ElFormItem>
        <ElFormItem label="费用（元）" required>
          <ElInputNumber v-model="draft.fee" :min="0" :max="999999" />　0 表示免费
        </ElFormItem>
        <ElFormItem label="上课时间" required><ElInput v-model="draft.schedule" maxlength="150" placeholder="例如 周六上午 · 4 课时"/></ElFormItem>
        <ElFormItem label="上课地点" required><ElInput v-model="draft.location" maxlength="150"/></ElFormItem>
        <ElFormItem label="课程简介" required><ElInput v-model="draft.summary" type="textarea" :rows="4" maxlength="1000" show-word-limit/></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton :disabled="busy" @click="open = false">取消</ElButton>
        <ElButton type="primary" :loading="busy" @click="save">保存</ElButton>
      </template>
    </ElDialog>
  </section>
</template>
<style scoped>
.training{padding:clamp(14px,2vw,24px);overflow-wrap:anywhere}
.training h3{font-size:19px;margin:22px 0 10px}
.training p{color:var(--quiet);line-height:1.85}
.training h4{font-size:16px;margin:0}
.training .el-select{max-width:100%}
.training .el-button{min-height:40px}
.training :deep(.el-select__wrapper){min-height:40px}
.training :deep(.el-table){--el-table-header-bg-color:#f5f8fd;--el-table-header-text-color:var(--quiet);--el-table-border-color:var(--line)}
.roster-heading{margin:24px 0 14px;border-top:1px solid var(--line);padding-top:18px;gap:8px;flex-wrap:wrap}
.roster-heading{display:flex;align-items:center;justify-content:space-between}
.summary{white-space:pre-wrap}
.toolbar-training .el-button{margin:0}
.toolbar-training{display:flex;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:20px;margin-bottom:20px}
@media(max-width:700px){
  .roster :deep(.el-table__header-wrapper){position:absolute;clip-path:inset(50%);width:1px;height:1px}
  .roster :deep(.el-table__body),.roster :deep(.el-table__empty-block){width:100%!important}
  .roster :deep(.el-table__body),.roster :deep(tbody){display:block}
  .roster :deep(tr){display:grid;padding:12px 0;border-top:1px solid var(--line)}
  .roster :deep(td.el-table__cell){display:flex;align-items:baseline;padding:5px 0;border:0}
  .roster :deep(td .cell){min-width:0;color:var(--ink);padding:0}
  .roster :deep(td::before){flex:none;width:6em;color:var(--quiet)}
  .roster :deep(td.student::before){content:"报名姓名"}
  .roster :deep(td.login::before){content:"登录账号"}
  .roster :deep(td.contact::before){content:"联系手机"}
  .roster :deep(td.created::before){content:"报名时间"}
}
@media(max-width:540px){
  .toolbar-training .el-button{flex:1 0 42%;padding-inline:8px}
  .toolbar-training .el-select{flex:1 0 100%}
}
</style>
