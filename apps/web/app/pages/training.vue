<script setup lang="ts">
import { ArrowLeft, ArrowRight, Clock3, MapPin, X } from '@lucide/vue'
definePageMeta({ alias: ['/wap/training'] })
useHead({ title: '培训报名 · 掌招福建' })
type Course = { id:number; title:string; fee:number; schedule:string; location:string; summary:string; enrolled:boolean }
const wap = useRoute().path.startsWith('/wap/')
const base = '/api/v1/auth/training'
const form = ref<HTMLDialogElement>()
const selected = ref<Course>()
const opening = ref<number>()
const accountName = ref('')
const courses = ref<Course[]>([])
const signedIn = ref(false)
const sessionVersion = ref(0)
const name = ref('')
const contact = ref('')
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const notice = ref('')
const filter = ref('全部')
const visible = computed(() => courses.value.filter(c => filter.value === '全部' || (c.fee ? '收费培训' : '免费培训') === filter.value))
let version = 0
async function load() {
  const current = ++version
  loading.value = true
  error.value = notice.value = ''
  try {
    const data = await $fetch<{signedIn:boolean; courses:Course[]}>(base)
    if (current !== version) return
    courses.value = data.courses
    signedIn.value = data.signedIn
  } catch {
    if (current === version) {
      selected.value = undefined
      courses.value = []
      error.value = '培训列表加载失败，请重试'
    }
  } finally { if (current === version) loading.value = false }
}
onMounted(load)
function sessionExpired() {
  signedIn.value = false
  sessionVersion.value++
  form.value?.close()
  notice.value = '登录已过期或账号已切换，请刷新页面后重新报名'
}
async function start(course: Course) {
  if (!signedIn.value || course.enrolled || opening.value) return
  const current = version
  opening.value = course.id
  notice.value = error.value = ''
  try {
    const defaults = await $fetch<{ name: string; contact: string | null }>(base + '/defaults', { retry: 0 })
    if (current !== version) return
    accountName.value = name.value = defaults.name
    contact.value = defaults.contact ?? ''
    selected.value = course
    form.value?.showModal()
  } catch (e: any) {
    if (current !== version) return
    if (e.status === 401) sessionExpired()
    else error.value = '报名信息加载失败，请重试'
  } finally { opening.value = undefined }
}
async function submit() {
  if (!selected.value || busy.value) return
  const course = selected.value
  busy.value = true
  error.value = ''
  try {
    await $fetch(base + '/enroll', { method:'POST', headers:{'x-zz-member':'1'},
      body:{course:course.id,name:name.value,contact:contact.value,account:accountName.value} })
    course.enrolled = true
    notice.value = '报名成功 · ' + course.title
    form.value?.close()
  } catch (e:any) {
    if (e.status === 401) {
      sessionExpired()
    } else if (e.status === 409) {
      course.enrolled = true
      notice.value = '你已报名该培训班'
      form.value?.close()
    } else error.value = e.data?.message || '提交失败，请稍后重试'
  } finally { busy.value = false }
}
function clearForm() {
  selected.value = undefined
  accountName.value = name.value = contact.value = error.value = ''
}
</script>

<template>
  <div class="page" :class="{wap}">
    <header><div><NuxtLink :to="wap ? '/wap' : '/'"><ArrowLeft :size="18"/>掌招福建</NuxtLink>
      <MemberLogin :key="sessionVersion" @changed="load"/>
    </div></header>
    <main>
      <h1>技能培训报名</h1>
      <div class="filters">
        <button v-for="item in ['全部','免费培训','收费培训']" :key="item" :aria-pressed="filter===item" @click="filter=item">{{ item }}</button>
      </div>
      <p v-if="visible.length && !loading && !error && !signedIn && !notice">请先点击右上角的「登录」，登录后即可报名。</p>
      <p v-if="notice && visible.length" role="status">{{ notice }}</p>
      <p v-if="loading">正在加载培训班…</p>
      <p v-else-if="error && !selected" role="alert">{{ error }} <button @click="load">重试</button></p>
      <div v-else-if="!visible.length" class="empty" aria-live="polite">
        <img src="/training-empty.svg" alt="" width="284" height="165">
        <h2>暂无可报名的{{ courses.length ? filter : '培训班' }}</h2>
        <p>{{ courses.length ? '换个分类看看，或稍后再来。' : '敬请期待' }}</p>
        <button v-if="courses.length" class="primary" @click="filter = '全部'">
          查看全部培训 <ArrowRight :size="16" aria-hidden="true"/>
        </button>
      </div>
      <section v-else>
        <article v-for="course in visible" :key="course.id">
          <h2>{{ course.title }}</h2>
          <p>{{ course.summary }}</p>
          <div><MapPin :size="16"/>{{ course.location }}</div>
          <div><Clock3 :size="16"/>{{ course.schedule }}</div>
          <footer><strong :class="{free:!course.fee}">{{ course.fee ? '¥' + course.fee : '免费培训' }}</strong>
            <button class="primary" :disabled="!signedIn || course.enrolled || !!opening" @click="start(course)">
              {{ course.enrolled ? '已报名' : opening === course.id ? '加载中…' : '立即报名' }}
            </button>
          </footer>
        </article>
      </section>
    </main>
    <dialog ref="form" aria-labelledby="course-name" @close="clearForm" @cancel="busy && $event.preventDefault()">
      <form @submit.prevent="submit">
        <button type="button" aria-label="关闭" :disabled="busy" @click="form?.close()"><X :size="20"/></button>
        <h2 id="course-name">{{ selected?.title }}</h2>
        <p>{{ selected?.fee ? '培训费 ¥' + selected.fee + '，本次仅登记报名' : '免费培训' }}</p>
        <label>姓名<input v-model.trim="name" required maxlength="40" autocomplete="name" placeholder="请输入姓名"></label>
        <label>联系手机<input v-model.trim="contact" type="tel" required pattern="1[3-9][0-9]{9}" maxlength="11" autocomplete="tel" placeholder="请输入 11 位手机号"></label>
        <p>修改仅对本次报名生效，不影响账号信息。</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">{{ busy ? '提交中…' : '确认报名' }}</button>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.page{container-type:inline-size;min-height:100vh;overflow-wrap:anywhere}
.page *{box-sizing:border-box}
.wap{max-width:480px;margin:auto}
header{background:white;border-bottom:1px solid var(--line)}
header div,main{width:var(--wrap);margin:auto}
header div,a,article div,footer,.filters{display:flex;align-items:center;gap:10px}
header div{height:72px}
a{font-weight:700;font-size:19px;text-decoration:none;color:inherit}
main{padding:30px 0}
h1,h2{margin:0 0 12px}
h1{font-size:28px;margin-bottom:22px}
.filters{flex-wrap:wrap;margin-bottom:16px}
.filters button{box-shadow:var(--shadow)}
article{display:flex;flex-direction:column}
article svg{color:var(--blue);flex:none}
article div:last-of-type{margin-bottom:20px}
article p{flex:1}
h2{font-size:20px}
:where(button:not(.auth-entry)){border:0;border-radius:10px;background:white;padding:10px 18px;font:inherit;color:inherit;cursor:pointer}
.primary,[aria-pressed=true]{background:var(--blue);color:white}
button:disabled{background:#edf2fa;color:#54698c;cursor:not-allowed}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:20px;margin-top:24px}
article,dialog,.empty{background:white;border:1px solid var(--line);padding:24px;border-radius:16px;box-shadow:var(--shadow);color:inherit}
.empty{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:420px;margin-top:24px;padding-bottom:33px;text-align:center}
.empty img{max-width:100%;height:auto}
.empty h2{margin:14px 0 0;font-size:21px;line-height:32px}
.empty p{margin:6px 0 0;font-size:15px;color:var(--muted)}
.empty button{display:flex;align-items:center;gap:8px;margin-top:24px;padding:10px 20px 10px 24px;box-shadow:0 4px 10px #225ffa1a}
.empty button:hover{background:#194fdc}
@media(max-width:520px){
  .empty{min-height:350px;padding:32px 16px}
  .empty img{width:226px}
  .empty h2{font-size:19px}
  .empty p{font-size:14px}
}
article div,p{color:var(--muted);margin:8px 0;font-size:14px}
article p{margin-bottom:20px}
footer{justify-content:space-between;border-top:1px solid #edf1f8;margin-top:auto;padding-top:16px}
strong{color:var(--pay);font-size:19px}
.free,[role=status]{color:#08765b}
dialog{width:min(92vw,410px)}
dialog::backdrop{background:#10234666}
form button[type=button]{float:right;padding:4px}
label{display:block;margin-top:16px}
input,form .primary{box-sizing:border-box;width:100%;padding:12px;margin-top:6px;font:16px var(--font)}
input{border:1px solid #d6dfed;border-radius:10px}
[role=alert]{color:#b32020}
@container(max-width:520px){
  header div{height:60px}
  main{padding:22px 0}
  h1{font-size:23px;margin-bottom:16px}
  h2{font-size:18px}
  .filters{gap:7px}
  .filters button{padding:10px 12px;font-size:14px}
  article{padding:18px}
  section{gap:14px;margin-top:14px}
}
</style>
