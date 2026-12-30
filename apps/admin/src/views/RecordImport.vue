<script setup lang="ts">
import { ref } from 'vue'
import { ElDialog, ElMessage } from 'element-plus'
import { Upload, Download } from '@lucide/vue'
import { call, sections, states, statusNames, type Options } from '../core'
import { headers, importTemplate, parseImport } from '../recordImport'

const props = defineProps<{ page: keyof typeof headers; options: Options }>()
const emit = defineEmits(['saved'])
const title = sections[props.page].single
const open = ref(false)
const busy = ref(false)
const error = ref('')
const file = ref<File>()
const overrideStatus = ref('')
const statusChoices = (states[props.page] ?? []).map(key => statusNames[key])

function showImport() {
  file.value = undefined
  error.value = ''
  overrideStatus.value = ''
  open.value = true
}

function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([importTemplate(props.page)], { type: 'text/csv;charset=utf-8' }))
  a.download = title + '导入模板.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

async function submit() {
  if (busy.value || !file.value) return
  busy.value = true
  error.value = ''
  try {
    if (file.value.size > 102400) throw new Error('文件超过 100 KB，请拆分文件')
    const bytes = await file.value.arrayBuffer()
    let csv: string
    try {
      csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      throw new Error('请另存为 CSV UTF-8 格式')
    }
    const rows = parseImport(csv, props.page, overrideStatus.value)
    const result = await call('pages/' + props.page + '/import', rows)
    open.value = false
    ElMessage.success('已导入 ' + result.count + ' 条' + title)
    emit('saved')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button class="secondary import-button" @click="showImport"><Upload />导入{{ title }}</button>
  <ElDialog v-model="open" :title="'批量导入' + title" width="min(540px, 94vw)" append-to-body
    destroy-on-close :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy">
    <div class="instructions">
      <button class="link" @click="download"><Download />下载{{ title }}导入模板</button>
      <p>第二行为示例，可直接替换或在下方填写。仅修改状态或保留原样的示例行会自动跳过。</p>
      <label>审核状态
        <select v-model="overrideStatus" :disabled="busy">
          <option value="">按模板逐行设置</option>
          <option v-for="label in statusChoices" :key="label" :value="label">
            全部设为{{ label }}{{ ['已认证', '已发布'].includes(label) ? '（审核通过）' : '' }}
          </option>
        </select>
      </label>
      <p v-if="overrideStatus">本次所有{{ title }}将设为「{{ overrideStatus }}」，忽略模板中的审核状态。</p>
      <p v-else>
        「审核状态」可填{{ statusChoices.join('、') }}，也可像示例一样填「审核通过」。
        留空或使用旧模板时默认为{{ page === 'companies' ? '待审核' : '草稿' }}。
      </p>
      <p v-if="page === 'companies'">审核通过后公司即为已认证。公司名称、城市必填。公司名称不可重复。信用代码请按文本填写。</p>
      <template v-else>
        <p v-if="!overrideStatus || overrideStatus === '已发布'">
          <strong>审核通过的岗位将立即发布。</strong>所属公司须已认证，职位分类和城市须已启用。
        </p>
        <p>前五列必填。请先导入公司，再填写完整公司名称。重复导入会新增岗位。</p>
        <p>工作类型可填全职（默认）、兼职、短期、实习。计薪方式可填面议（默认）、月、天、小时、件。非面议须填写薪资上下限（元）。多项福利用顿号分隔。</p>
      </template>
      <details>
        <summary>查看可用名称</summary>
        <p>城市：{{ options.cities?.map(c => c.name).join('、') }}</p>
        <template v-if="page === 'jobs'">
          <p>职位分类：{{ options.categories?.filter(c => c.enabled).map(c => c.name).join('、') }}</p>
          <p>福利：{{ options.benefits?.map(c => c.name).join('、') }}</p>
        </template>
      </details>
      <p>请保留表头并另存为 CSV UTF-8，每次最多 100 条。任一行校验失败，整批不写入。</p>
      <input type="file" accept=".csv" aria-label="选择导入文件" :disabled="busy"
        @change="file = ($event.target as HTMLInputElement).files?.[0]; error = ''" />
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
    <template #footer>
      <button :disabled="busy" @click="open = false">取消</button>
      <button class="primary" style="margin-left: 20px" :disabled="busy || !file" @click="submit">
        {{ busy ? '导入中…' : '确认导入' }}
      </button>
    </template>
  </ElDialog>
</template>

<style scoped>
.import-button { margin-left: auto; color: var(--ink); }
.instructions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
  max-height: max(160px, 80dvh - 150px);
  overflow-y: auto;
  padding: 4px;
}
.instructions > button { justify-self: start; }
.instructions input[type=file] { background: #f5f8fd; height: auto; padding: 9px; }
.instructions label { display: grid; gap: 6px; }
details { max-height: 160px; overflow: auto; }
summary { cursor: pointer; color: var(--blue); }
[role=alert] { color: #b42318; }
@media (max-width: 540px) {
  .import-button { font-size: 13px; }
  .import-button svg { display: none; }
}
</style>
