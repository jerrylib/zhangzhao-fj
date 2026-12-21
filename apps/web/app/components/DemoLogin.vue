<script setup lang="ts">
type User = { name: string | null; suffix: string }
const dialog = ref<HTMLDialogElement>()
const user = ref<User | null>(null)
const mode = ref<'phone' | 'password'>('phone')
const account = ref('')
const secret = ref('')
const error = ref('')
const busy = ref(false)
const phone = computed(() => !user.value && mode.value === 'phone')
const base = '/api/v1/auth'
onMounted(async () => {
  try { user.value = (await $fetch<{ user: User | null }>(base)).user }
  catch { error.value = '登录服务暂不可用' }
})
function reset() {
  account.value = secret.value = error.value = ''
}
async function submit(action: 'setup' | 'login' | 'logout') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ user: User | null }>(base + '/' + action, {
      method: 'POST', headers: { 'x-demo-auth': '1' },
      body: { mode: mode.value, account: account.value, secret: secret.value },
    })
    user.value = result.user
    reset()
    if (!user.value || user.value.name) dialog.value?.close()
  } catch (e: any) {
    error.value = e.data?.message || '登录服务暂不可用，请稍后再试'
  } finally { busy.value = false }
}
</script>

<template>
  <button class="auth-entry" @click="dialog?.showModal()">{{ user ? '我的' : '登录' }}</button>
  <Teleport to="body">
    <dialog ref="dialog" aria-labelledby="auth-title" @close="reset">
      <button class="close" aria-label="关闭" @click="dialog?.close()">×</button>
      <h2 id="auth-title">{{ user ? user.name || '登录成功' : '登录掌招福建' }}</h2>
      <p v-if="user">测试账号 · 手机尾号 {{ user.suffix }}</p>
      <div v-else class="tabs">
        <button v-for="key in (['phone','password'] as const)" :key="key" :disabled="busy"
          :aria-pressed="mode === key" @click="reset(); mode = key">{{ key === 'phone' ? '验证码登录' : '密码登录' }}</button>
      </div>
      <form v-if="!user?.name" @submit.prevent="submit(user ? 'setup' : 'login')">
        <p v-if="user">可设置账号和密码，方便下次登录，也可以直接关闭。</p>
        <p v-else-if="phone">首次登录自动注册。请使用测试号码，验证码为 9527，无需收短信。</p>
        <label>{{ user ? '设置账号' : phone ? '手机号' : '账号或手机号' }}
          <input v-model.trim="account" required :inputmode="phone ? 'tel' : 'text'" :autocomplete="phone ? 'tel' : 'username'"
            :pattern="phone ? '1[3-9][0-9]{9}' : user ? '[a-zA-Z][a-zA-Z0-9_]{2,19}' : undefined"
            :placeholder="user ? '字母开头，3–20 位字母、数字或下划线' : phone ? '请输入 11 位手机号' : '请输入账号或手机号'">
        </label>
        <label>{{ phone ? '验证码' : '密码' }}
          <input v-model="secret" required :type="phone ? 'text' : 'password'" :inputmode="phone ? 'numeric' : 'text'"
            :autocomplete="phone ? 'one-time-code' : user ? 'new-password' : 'current-password'"
            :minlength="phone ? 4 : 8" :maxlength="phone ? 4 : 128" :placeholder="phone ? '请输入 4 位验证码' : '至少 8 位，请使用测试密码'">
        </label>
        <button class="primary" :disabled="busy">{{ user ? '保存账号和密码' : '登录' }}</button>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <button v-if="user" class="logout" :disabled="busy" @click="submit('logout')">退出登录</button>
    </dialog>
  </Teleport>
</template>

<style scoped>
button{cursor:pointer;background:none;border:0;color:#536885;font:inherit}
button.auth-entry{margin-left:auto;padding:8px;color:#225ffa;white-space:nowrap;font-weight:600}
dialog{box-sizing:border-box;width:min(390px,92vw);border:none;border-radius:20px;padding:30px;color:#122849;font:15px/1.6 system-ui;box-shadow:0 20px 80px #10234630}
dialog::backdrop{background:#10234666}
h2{margin:0 0 16px}
.close{position:absolute;right:16px;top:12px;font-size:26px}
.tabs{display:flex;border-bottom:1px solid #dde5ef}
.tabs button{flex:1;padding:9px}
[aria-pressed=true]{color:#225ffa;border-bottom:2px solid}
p{font-size:14px;color:#61748e}
label,input{display:block;margin-top:12px}
input,.primary{box-sizing:border-box;width:100%;padding:12px;border:1px solid #d6dfed;border-radius:10px;font-size:14px;margin-top:6px}
.primary{background:#225ffa;color:white;margin-top:22px}
.logout{display:block;margin:18px auto 0}
[role=alert]{color:#ba3030}
</style>
