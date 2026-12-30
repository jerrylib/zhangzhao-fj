<script setup lang="ts">
import { CircleUserRound, MessageCircleMore, X } from '@lucide/vue'
defineProps<{ profile?: boolean }>()
const emit = defineEmits(['changed', 'dismiss'])
type User = { name: string; suffix: string | null }
const modes = { phone: '验证码登录', password: '密码登录', wechat: '微信扫码' }
type Mode = keyof typeof modes
const base = '/api/v1/auth'
const dialog = ref<HTMLDialogElement>()
const user = ref<User | null>(null)
const mode = ref<Mode>('phone')
const setupToken = ref('')
const setting = computed(() => !!setupToken.value)
const account = ref('')
const secret = ref('')
const error = ref('')
const busy = ref(false)
const pending = ref(false)
const sentTo = ref('')
const devCode = ref('')
const countdown = ref(0)
const remaining = computed(() => sentTo.value && account.value === sentTo.value ? countdown.value : 0)
let timer: ReturnType<typeof setInterval>
onUnmounted(() => clearInterval(timer))

onMounted(async () => {
  try {
    const result = await $fetch<{ user: User | null }>(base)
    if (!busy.value && !dialog.value?.open) user.value = result.user
  }
  catch { error.value = '登录服务暂不可用' }
})

function requireLogin() {
  pending.value = true
  user.value = null
  dialog.value?.showModal()
}
defineExpose({ requireLogin })

function switchMode(next: Mode) {
  if (setting.value) sentTo.value = ''
  mode.value = next
  setupToken.value = secret.value = error.value = ''
  account.value = next === 'phone' ? sentTo.value : ''
}
function closed() {
  if (pending.value && !user.value) emit('dismiss')
  pending.value = false
  sentTo.value = devCode.value = ''
  switchMode('phone')
}

async function sendCode() {
  if (busy.value || remaining.value) return
  if (!/^1[3-9]\d{9}$/.test(account.value)) {
    error.value = '请输入正确的 11 位手机号'
    return
  }
  busy.value = true
  error.value = secret.value = devCode.value = ''
  try {
    const result = await $fetch<{ devCode?: string }>(base + '/code', {
      method: 'POST', headers: { 'x-zz-member': '1' }, body: { account: account.value },
    })
    sentTo.value = account.value
    devCode.value = result.devCode || ''
    const until = Date.now() + 60000
    countdown.value = 60
    clearInterval(timer)
    timer = setInterval(() => {
      countdown.value = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      if (!countdown.value) clearInterval(timer)
    }, 1000)
  } catch (e: any) {
    error.value = e.data?.message || '验证码发送失败，请稍后重试'
  } finally { busy.value = false }
}

async function submit(action: 'setup' | 'login' | 'logout') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const credentials = { account: account.value, secret: secret.value }
    const result = await $fetch<{ user: User | null; setupToken?: string }>(base + '/' + action, {
      method: 'POST', headers: { 'x-zz-member': '1' },
      body: action === 'logout' ? {} : action === 'setup'
        ? { ...credentials, setupToken: setupToken.value }
        : { ...credentials, mode: mode.value },
    })
    if (result.setupToken) {
      sentTo.value = account.value
      setupToken.value = result.setupToken
      account.value = secret.value = devCode.value = ''
      return
    }
    user.value = result.user
    dialog.value?.close()
    emit('changed')
  } catch (e: any) {
    if (action === 'setup' && e.status === 401) switchMode('phone')
    error.value = action === 'setup' && e.status === 409
      ? '用户名已被使用，请换一个'
      : e.data?.message || '登录服务暂不可用，请稍后再试'
  } finally { busy.value = false }
}
</script>

<template>
  <button class="auth-entry" :class="{ profile }" @click="dialog?.showModal()">
    <CircleUserRound v-if="profile" :size="21" aria-hidden="true" />
    <span>{{ user ? (profile ? user.name : '我的') : '登录' }}</span>
  </button>
  <Teleport to="body">
    <dialog ref="dialog" aria-labelledby="auth-title" @cancel="busy && $event.preventDefault()" @close="closed">
      <button class="close" :disabled="busy" aria-label="关闭" @click="dialog?.close()"><X :size="20" /></button>
      <h2 id="auth-title">{{ user ? user.name : setting ? '设置用户名和密码' : '登录掌招福建' }}</h2>
      <template v-if="user">
        <p>{{ user.suffix ? '手机尾号 ' + user.suffix : '个人账号' }}</p>
        <button class="primary" :disabled="busy" @click="submit('logout')">退出登录</button>
      </template>
      <template v-else>
        <p v-if="setting">手机号 {{ sentTo.slice(0, 3) }}****{{ sentTo.slice(-4) }} 已验证。设置后，可用用户名或手机号配合密码登录。</p>
        <div v-else class="tabs">
          <button v-for="(label, key) in modes" :key="key" :disabled="busy"
            :aria-pressed="mode === key" @click="mode !== key && switchMode(key)">{{ label }}</button>
        </div>
        <div v-if="mode === 'wechat'" class="wechat">
          <div class="qr" role="img" aria-label="微信登录示意二维码，无法扫码登录">
            <MessageCircleMore :size="26" aria-hidden="true" />
          </div>
          <strong>微信扫码登录暂未开放</strong>
          <p>二维码仅作展示，请使用验证码或密码登录。</p>
        </div>
        <form v-else :key="setting ? 'setup' : mode" @submit.prevent="submit(setting ? 'setup' : 'login')">
          <template v-if="mode === 'phone' && !setting">
            <label>手机号
              <input v-model.trim="account" required type="tel" autocomplete="tel" pattern="1[3-9][0-9]{9}"
                maxlength="11" :disabled="busy" placeholder="请输入 11 位手机号" @input="secret = error = ''">
            </label>
            <label for="member-code">短信验证码</label>
            <div class="code-row">
              <input id="member-code" v-model="secret" required inputmode="numeric" autocomplete="one-time-code"
                pattern="[0-9]{6}" maxlength="6" :disabled="busy" placeholder="6 位验证码">
              <button type="button" :disabled="busy || !!remaining" @click="sendCode">
                {{ remaining ? remaining + ' 秒后重发' : sentTo && account === sentTo ? '重新发送' : '获取验证码' }}
              </button>
            </div>
            <p v-if="sentTo && sentTo === account" role="status">
              {{ devCode ? '本地测试码 ' + devCode + '（未发送短信）' : '验证码已发送，5 分钟内有效。' }}
            </p>
            <p v-else>首次登录需验证手机号，再设置用户名和密码。</p>
          </template>
          <template v-else>
            <label>{{ setting ? '用户名' : '用户名或手机号' }}
              <input v-model.trim="account" required autocomplete="username" maxlength="20" :disabled="busy"
                :pattern="setting ? '[a-zA-Z][a-zA-Z0-9_]{2,19}' : undefined"
                :placeholder="setting ? '请输入用户名' : '请输入用户名或手机号'">
            </label>
            <small v-if="setting">字母开头，3–20 位字母、数字或下划线</small>
            <label>密码
              <input v-model="secret" required type="password" :autocomplete="setting ? 'new-password' : 'current-password'"
                minlength="10" maxlength="128" :disabled="busy" :placeholder="setting ? '请设置 10–128 位密码' : '请输入密码'">
            </label>
          </template>
          <button class="primary" :disabled="busy">{{ setting ? '完成设置并登录' : '登录' }}</button>
          <button v-if="setting" class="back" type="button" :disabled="busy" @click="switchMode('phone')">更换手机号</button>
        </form>
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
    </dialog>
  </Teleport>
</template>
<style scoped>
button{cursor:pointer;background:none;border:0;color:#536885;font:inherit}
button.auth-entry{display:flex;align-items:center;justify-content:center;min-width:0;max-width:40%;margin-left:auto;padding:0 18px;min-height:40px;gap:7px;color:white;white-space:nowrap;font-weight:600;font-size:14px;border-radius:24px;background:var(--blue)}
button.auth-entry:hover{background:#174de2}
.auth-entry span{overflow:hidden;text-overflow:ellipsis;max-width:15ch}
.auth-entry svg{flex:none;width:18px;height:18px}
dialog{box-sizing:border-box;width:min(410px,92vw);border:none;border-radius:20px;padding:clamp(20px,6vw,30px);color:var(--ink);font:15px/1.6 var(--font);box-shadow:0 20px 80px #10234630}
dialog::backdrop{background:#10234666}
h2{margin:0 28px 16px 0;overflow-wrap:anywhere}
.close{position:absolute;right:12px;top:14px;padding:8px;display:flex;border-radius:50%}
.close:hover{background:#f0f5fc}
.tabs{display:flex;border-bottom:1px solid #dde5ef;margin-bottom:20px}
.tabs button{flex:1;padding:9px 0;font-size:14px;white-space:nowrap}
[aria-pressed=true]{color:var(--blue);border-bottom:2px solid;font-weight:600}
p,small{font-size:13px;color:var(--muted)}
small{display:block;margin-top:5px}
label{display:block;margin-top:16px;font-size:14px;font-weight:500}
input,.primary,.code-row button{box-sizing:border-box;width:100%;padding:12px;border:1px solid #d6dfed;border-radius:10px;font:16px var(--font);margin-top:6px}
input:focus{outline:2px solid #225ffa33;border-color:#225ffa}
.code-row{display:flex;gap:10px}
.code-row input{min-width:0;flex:1}
.code-row button{width:108px;padding:0;font-size:14px;color:var(--blue);background:#eef4ff;border-color:transparent}
.primary{background:var(--blue);color:white;margin-top:20px;font-weight:600;border:0}
.primary:hover:enabled{background:#174de2}
button:disabled{cursor:default;opacity:.6}
.back{display:block;margin:14px auto 0;font-size:14px}
.wechat{text-align:center;padding:6px 0}
.wechat p{margin:6px 0 0}
.qr{display:grid;place-items:center;width:174px;height:174px;background:white url('/wechat-placeholder.svg') center/150px no-repeat;margin:0 auto 16px;border:1px solid #dde5ef;border-radius:14px}
.qr svg{color:white;background:#07af5b;border-radius:10px;padding:5px;border:4px solid white}
[role=alert]{color:#ba3030}
@container (max-width:760px){
  button.auth-entry{padding:0 14px;min-height:36px;font-size:13px}
  .auth-entry span{max-width:9ch}
}
@container (max-width:540px){.auth-entry svg{display:none}}
@media(max-width:360px){dialog{padding:16px}.tabs button{font-size:13px}}
</style>
