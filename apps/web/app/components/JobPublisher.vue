<script setup lang="ts">
import { MapPin, Phone, UserRound } from '@lucide/vue'
import type { JobDetail } from '~/utils/recruitment'
const props = defineProps<{ job: JobDetail }>()
defineEmits(['login'])
type Publisher = {
  name: string
  lastLogin: string | null
  contact: null | { phone:string; qq:string; wechat:string; workWechat:string; address:string|null }
}
const publisher = ref<Publisher>()
const contact = computed(() => publisher.value?.contact)
const codes = { workWechat:'企业微信', wechat:'微信' }
const failed = ref(false)
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Shanghai' })
const locationText = computed(() => [props.job.city, props.job.area, contact.value?.address].filter(Boolean).join(' · '))
let request = 0
async function load() {
  const current = ++request
  failed.value = false
  publisher.value = undefined
  if (document.hidden) return
  try {
    const data = await $fetch<Publisher>('/api/v1/auth/jobs/' + props.job.id + '/publisher', { retry:0, cache:'no-store' })
    if (current === request) publisher.value = data
  } catch { if (current === request) failed.value = true }
}
onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', load)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', load))
</script>
<template>
  <section class="publisher">
    <p class="hint">联系时请说明是在 <b>掌招福建</b> 看到的职位。</p>
    <h2>职位发布者</h2>
    <p v-if="failed" role="alert">暂时无法获取发布者信息 <button @click="load">重试</button></p>
    <template v-else-if="publisher">
      <div class="person">
        <span class="avatar"><UserRound :size="24"/></span>
        <div><strong>{{ publisher.name }}</strong>
          <small v-if="publisher.lastLogin">最近登录：{{ date.format(new Date(publisher.lastLogin)) }}</small>
          <small v-else>{{ job.company }}</small>
        </div>
        <a v-if="contact?.phone" class="call" :href="'tel:' + contact.phone"><Phone :size="16"/>立即联系</a>
      </div>
      <div class="contacts">
        <div v-if="!contact" class="locked">
          <span>登录个人账号后查看联系方式</span>
          <button @click="$emit('login')">登录查看</button>
        </div>
        <template v-else>
          <div v-if="contact.phone">手机　<a :href="'tel:' + contact.phone">{{ contact.phone }}</a></div>
          <div v-if="contact.qq">QQ　 {{ contact.qq }}</div>
          <div v-if="contact.wechat || contact.workWechat" class="codes">
            <template v-for="(label,key) in codes" :key="key">
              <figure v-if="contact[key]">
                <img :src="contact[key]" :alt="label + '二维码'"><figcaption>{{ label }}扫码联系</figcaption>
              </figure>
            </template>
          </div>
          <span v-else-if="!contact.phone && !contact.qq">发布者暂未提供联系方式</span>
        </template>
        <div class="address"><MapPin :size="16"/>工作地址：{{ locationText }}
          <a v-if="contact?.address" :href="'https://uri.amap.com/search?keyword=' + encodeURIComponent(locationText)" target="_blank" rel="noreferrer">查看地图</a>
        </div>
      </div>
    </template>
    <p v-else>正在加载发布者信息…</p>
  </section>
</template>
<style scoped>
.publisher .hint{font-size:14px;margin:15px 0 26px}
.hint b{color:var(--pay)}
.person,.locked,.address,.call,.codes{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.avatar{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:#e7efff;color:var(--blue)}
.person strong{font-size:17px}
.person>div,.contacts>*{min-width:0}
.person small{display:block;color:var(--muted)}
.publisher button,.publisher a.call{padding:7px 15px;background:var(--blue);border:0;border-radius:8px;color:white;cursor:pointer;font:inherit}
.publisher a.call{background:#088465;margin-left:auto}
.locked{font-size:14px;color:var(--muted)}
.locked button{margin-left:auto}
.contacts{padding:16px;background:var(--canvas);border-radius:12px;margin-top:18px;display:grid;gap:14px}
.contacts a{color:var(--blue);font-weight:600}
.address{color:var(--muted);font-size:14px;gap:6px}
.codes figure{margin:0;text-align:center;font-size:13px;color:var(--muted)}
.codes img{display:block;width:180px;max-width:100%;height:auto;border-radius:8px}
@container (max-width:440px){.locked button{width:100%;min-height:44px}}
</style>
