<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElDialog, ElButton, ElInput, ElMessage } from 'element-plus'
import { call, message, type Row } from '../core'
const props = defineProps<{ job: Row }>()
const emit = defineEmits(['close'])
const path = 'job-contacts/' + props.job.id
const codes = { workWechat: '企业微信二维码', wechat: '微信二维码' }
type Form = Record<'name' | 'phone' | 'qq' | keyof typeof codes, string>
const form = ref<Form>()
const busy = ref(false)
onMounted(async () => {
  try { form.value = await call<Form>(path) }
  catch (e) { message(e); emit('close') }
})
async function upload(key: keyof typeof codes, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !form.value) return
  if (!['image/png','image/jpeg'].includes(file.type) || file.size > 5000000)
    return ElMessage.warning('请选择 5 MB 以内的 PNG 或 JPG 图片')
  busy.value = true
  try {
    const image = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 480 / Math.max(image.width, image.height))
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    image.close()
    for (const quality of [0.92, 0.8, 0.65, 0.5]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= 43000) { form.value[key] = data; return }
    }
    ElMessage.warning('请裁剪图片，只保留二维码区域')
  } catch { ElMessage.error('图片读取失败') }
  finally { busy.value = false }
}
async function save() {
  if (!form.value || busy.value) return
  busy.value = true
  try {
    await call(path, form.value)
    ElMessage.success('联系方式已保存')
    emit('close')
  } catch (e) { message(e) }
  finally { busy.value = false }
}
</script>
<template>
  <ElDialog :model-value="true" :title="job.name + ' · 联系方式'" width="min(92vw,540px)" @close="emit('close')">
    <form v-if="form" class="publisher-form" @submit.prevent="save">
      <label>职位发布者（公开）<ElInput v-model="form.name" maxlength="30" placeholder="例如 王经理，请勿填写联系方式"/></label>
      <small>以下内容仅登录后可见，可同时填写多种方式。</small>
      <label>手机号码<ElInput v-model="form.phone" maxlength="11" placeholder="11 位手机号"/></label>
      <label>QQ 号<ElInput v-model="form.qq" maxlength="12"/></label>
      <div v-for="(label,key) in codes" :key="key">
        <label>{{ label }} <input type="file" accept="image/png,image/jpeg" :disabled="busy" @change="upload(key,$event)"></label>
        <template v-if="form[key]">
          <img :src="form[key]" :alt="label" width="140">
          <ElButton link type="danger" @click="form[key] = ''">移除</ElButton>
        </template>
      </div>
      <ElButton native-type="submit" type="primary" :loading="busy">保存联系方式</ElButton>
    </form>
  </ElDialog>
</template>
<style scoped>
.publisher-form{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.publisher-form input[type=file]{height:auto;padding:9px;background:#f5f8fd}
.publisher-form .el-button--primary{min-height:42px}
.publisher-form label{display:grid;gap:6px}
.publisher-form img{margin-top:8px;vertical-align:middle}
</style>
