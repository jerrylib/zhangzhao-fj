<script setup lang="ts">
import { ArrowLeft, Clock3, MapPin, X } from '@lucide/vue'
definePageMeta({ alias: ['/wap/training'] })
if (!import.meta.dev) throw createError({ statusCode: 404 })
useHead({ title: '培训报名 · 掌招福建' })
type Course = { id:number; title:string; fee:number; schedule:string; location:string; summary:string; enrolled:number }
const wap = useRoute().path.startsWith('/wap/')
const base = '/api/v1/auth/training'
const login = ref<{ requireLogin(): void }>()
const form = ref<HTMLDialogElement>()
const selected = ref<Course>()
const courses = ref<Course[]>([])
const phone = ref('')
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
    const data = await $fetch<{phone:string|null; courses:Course[]}>(base)
    if (current !== version) return
    courses.value = data.courses
    phone.value = data.phone || ''
    if (selected.value && phone.value) {
      const course = courses.value.find(c => c.id === selected.value?.id)
      if (course && !course.enrolled) start(course)
      else { selected.value = undefined; notice.value = '你已报名该培训班' }
    }
  } catch {
    if (current === version) error.value = '培训列表加载失败，请重试'
  } finally { if (current === version) loading.value = false }
}
onMounted(load)
function start(course: Course) {
  selected.value = course
  notice.value = error.value = ''
  if (!phone.value) return login.value?.requireLogin()
  name.value = ''
  contact.value = phone.value
  form.value?.showModal()
}
async function submit() {
  if (!selected.value || busy.value) return
  const course = selected.value
  busy.value = true
  error.value = ''
  try {
    await $fetch(base + '/enroll', { method:'POST', headers:{'x-demo-auth':'1'},
      body:{course:course.id,name:name.value,contact:contact.value} })
    course.enrolled = 1
    notice.value = '报名成功 · ' + course.title
    form.value?.close()
  } catch (e:any) {
    if (e.status === 401) {
      phone.value = ''
      form.value?.close()
      login.value?.requireLogin()
    } else if (e.status === 409) {
      course.enrolled = 1
      notice.value = '你已报名该培训班'
      form.value?.close()
    } else error.value = e.data?.message || '提交失败，请稍后重试'
  } finally { busy.value = false }
}
function clearForm() {
  if (phone.value) selected.value = undefined
  name.value = contact.value = error.value = ''
}
</script>

<template>
  <div class="page" :class="{wap}">
    <header><div><NuxtLink :to="wap ? '/wap' : '/'"><ArrowLeft :size="18"/>掌招福建</NuxtLink>
      <DemoLogin ref="login" @changed="load" @dismiss="selected = undefined"/>
    </div></header>
    <main>
      <h1>技能培训报名</h1>
      <div class="filters">
        <button v-for="item in ['全部','免费培训','收费培训']" :key="item" :aria-pressed="filter===item" @click="filter=item">{{ item }}</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="loading">正在加载培训班…</p>
      <p v-else-if="error && !selected" role="alert">{{ error }} <button @click="load">重试</button></p>
      <p v-else-if="!visible.length">暂无可报名的培训班</p>
      <section v-else>
        <article v-for="course in visible" :key="course.id">
          <h2>{{ course.title }}</h2>
          <p>{{ course.summary }}</p>
          <div><MapPin :size="16"/>{{ course.location }}</div>
          <div><Clock3 :size="16"/>{{ course.schedule }}</div>
          <footer><strong :class="{free:!course.fee}">{{ course.fee ? '¥' + course.fee : '免费培训' }}</strong>
            <button class="primary" :disabled="!!course.enrolled" @click="start(course)">{{ course.enrolled ? '已报名' : '立即报名' }}</button>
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
        <p>联系方式仅用于培训通知，修改不会影响登录手机号。</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">{{ busy ? '提交中…' : '确认报名' }}</button>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.page{background:#f5f8fd;color:#122849;min-height:100vh;font:15px/1.6 system-ui}
.wap{max-width:480px;margin:auto}
header{background:white}
header div,main{width:min(94%,990px);margin:auto}
header div,a,article div,footer,.filters{display:flex;align-items:center;gap:10px}
header div{height:68px}
a{font-weight:700;font-size:19px;text-decoration:none;color:inherit}
main{padding:30px 0}
h1,h2{margin:0 0 12px}
h2{font-size:20px}
button{border:0;border-radius:22px;background:white;padding:10px 18px;font:inherit;color:inherit;cursor:pointer}
.primary,[aria-pressed=true]{background:#225ffa;color:white}
button:disabled{background:#edf2fa;color:#54698c;cursor:default}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:20px;margin-top:24px}
article,dialog{background:white;border:1px solid #e5ecf7;padding:24px;border-radius:18px;box-shadow:0 6px 20px #14388108;color:inherit}
article div,p{color:#61748e;margin:8px 0;font-size:14px}
article p{margin-bottom:20px}
footer{justify-content:space-between;border-top:1px solid #edf1f8;margin-top:20px;padding-top:16px}
strong{color:#d4551d;font-size:19px}
.free,[role=status]{color:#008361}
dialog{width:min(80vw,360px)}
dialog::backdrop{background:#10234666}
form button[type=button]{float:right;padding:4px}
label{display:block;margin-top:16px}
input,form .primary{box-sizing:border-box;width:100%;padding:12px;margin-top:6px;font-size:15px}
input{border:1px solid #d6dfed;border-radius:10px}
[role=alert]{color:#b32020}
@media(max-width:400px){.filters button{padding:9px 12px}}
</style>
