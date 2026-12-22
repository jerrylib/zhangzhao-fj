<script setup lang="ts">
import { CircleUserRound } from '@lucide/vue'
defineProps<{ profile?: boolean }>()
const emit = defineEmits(['changed', 'dismiss'])
const pending = ref(false)
function requireLogin() {
  pending.value = true
  user.value = null
  dialog.value?.showModal()
}
defineExpose({ requireLogin })
function closed() {
  reset()
  if (pending.value && !user.value) emit('dismiss')
  pending.value = false
}
type User = { name: string | null; suffix: string | null }
const dialog = ref<HTMLDialogElement>()
const user = ref<User | null>(null)
const modes = { phone: '手机尾号', password: '密码登录', register: '注册账号' }
const mode = ref<keyof typeof modes>('phone')
const setting = computed(() => !!user.value || mode.value === 'register')
const account = ref('')
const secret = ref('')
const error = ref('')
const busy = ref(false)
const forget = ref(false)
const phone = computed(() => !user.value && mode.value === 'phone')
const base = '/api/v1/auth'
onMounted(async () => {
  try {
    const result = await $fetch<{ user: User | null }>(base)
    if (!busy.value && !dialog.value?.open) user.value = result.user
  }
  catch { error.value = '登录服务暂不可用' }
})
function reset() {
  forget.value = false
  account.value = secret.value = error.value = ''
}
async function submit(action: 'setup' | 'login' | 'logout') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ user: User | null }>(base + '/' + action, {
      method: 'POST', headers: { 'x-zz-member': '1' },
      body: action === 'logout' ? { forget: forget.value } : { mode: mode.value, account: account.value, secret: secret.value },
    })
    user.value = result.user
    reset()
    if (pending.value || !user.value || user.value.name) dialog.value?.close()
    emit('changed')
  } catch (e: any) {
    error.value = e.data?.message || '登录服务暂不可用，请稍后再试'
  } finally { busy.value = false }
}
</script>

<template>
  <button class="auth-entry" :class="{ profile }" @click="dialog?.showModal()">
    <CircleUserRound v-if="profile" :size="21" aria-hidden="true" />
    <span>{{ user ? (profile ? user.name || '****' + user.suffix : '我的') : '登录' }}</span>
  </button>
  <Teleport to="body">
    <dialog ref="dialog" aria-labelledby="auth-title" @cancel="busy && $event.preventDefault()" @close="closed">
      <button class="close" :disabled="busy" aria-label="关闭" @click="dialog?.close()">×</button>
      <h2 id="auth-title">{{ user ? user.name || '登录成功' : '登录掌招福建' }}</h2>
      <p v-if="user">{{ user.suffix ? '手机尾号 ' + user.suffix : '个人账号' }}</p>
      <div v-else class="tabs">
        <button v-for="(label, key) in modes" :key="key" :disabled="busy"
          :aria-pressed="mode === key" @click="reset(); mode = key">{{ label }}</button>
      </div>
      <form v-if="!user?.name" @submit.prevent="submit(user ? 'setup' : 'login')">
        <p v-if="user">请设置账号和密码，方便换设备或清除浏览器数据后登录。</p>
        <p v-else-if="phone">首次登录自动注册。请输入手机号后四位，无需接收短信。仅在个人设备上使用，退出后仍会记住此浏览器。换设备或清除浏览器数据前请设置密码。</p>
        <p v-else-if="mode === 'password'">已关联手机号的账号，登录后可在此浏览器使用尾号登录。公用设备退出时请取消。</p>
        <label>{{ setting ? '设置账号' : phone ? '手机号' : '账号或手机号' }}
          <input v-model.trim="account" required :inputmode="phone ? 'tel' : 'text'" :autocomplete="phone ? 'tel' : 'username'"
            :pattern="phone ? '1[3-9][0-9]{9}' : setting ? '[a-zA-Z][a-zA-Z0-9_]{2,19}' : undefined"
            :maxlength="phone ? 11 : 20" :disabled="busy"
            :placeholder="setting ? '字母开头，3–20 位字母、数字或下划线' : phone ? '请输入 11 位手机号' : '请输入账号或手机号'">
        </label>
        <label>{{ phone ? '验证码（手机后四位）' : '密码' }}
          <input v-model="secret" required :type="phone ? 'text' : 'password'" :inputmode="phone ? 'numeric' : 'text'"
            :autocomplete="phone ? 'off' : setting ? 'new-password' : 'current-password'"
            :pattern="phone ? '[0-9]{4}' : undefined" :disabled="busy"
            :minlength="phone ? 4 : 10" :maxlength="phone ? 4 : 128" :placeholder="phone ? '请输入手机后四位' : '至少 10 位'">
        </label>
        <button class="primary" :disabled="busy">{{ user ? '保存账号和密码' : setting ? '注册并登录' : '登录' }}</button>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <label v-if="user?.name && user.suffix" class="forget">
        <input v-model="forget" type="checkbox" :disabled="busy">退出时取消此浏览器的尾号登录
      </label>
      <button v-if="user" class="logout" :disabled="busy" @click="submit('logout')">退出登录</button>
    </dialog>
  </Teleport>
</template>

<style scoped>
button{cursor:pointer;background:none;border:0;color:#536885;font:inherit}
button.auth-entry{max-width:40%;overflow:hidden;text-overflow:ellipsis;margin-left:auto;padding:8px;color:#225ffa;white-space:nowrap;font-weight:600}
dialog{box-sizing:border-box;width:min(390px,92vw);border:none;border-radius:20px;padding:30px;color:#122849;font:15px/1.6 system-ui;box-shadow:0 20px 80px #10234630}
dialog::backdrop{background:#10234666}
h2{margin:0 0 16px;overflow-wrap:anywhere}
.close{position:absolute;right:16px;top:12px;font-size:26px}
.tabs{display:flex;border-bottom:1px solid #dde5ef}
.tabs button{flex:1;padding:9px}
[aria-pressed=true]{color:#225ffa;border-bottom:2px solid}
p{font-size:14px;color:#61748e}
label,input{display:block;margin-top:12px}
input,.primary{box-sizing:border-box;width:100%;padding:12px;border:1px solid #d6dfed;border-radius:10px;font-size:14px;margin-top:6px}
.primary{background:#225ffa;color:white;margin-top:22px}
.forget{font-size:14px;color:#536885}
.forget input{display:inline;width:auto;margin:0 6px 0 0}
.logout{display:block;margin:18px auto 0}
[role=alert]{color:#ba3030}
button.auth-entry.profile{display:flex;align-items:center;gap:7px;min-width:0;margin-left:auto;padding:8px 14px;border-radius:24px;background:#eef4ff;color:#225ffa;font-size:14px}
button.auth-entry.profile:hover{background:#dfebff}
.profile svg{flex:none}
.profile span{overflow:hidden;text-overflow:ellipsis;max-width:15ch}
@container (max-width:760px){
  button.auth-entry.profile{padding:6px 8px;gap:4px}
  .profile span{max-width:9ch}
}
@container (max-width:400px){.profile svg{display:none}}
</style>
