<script setup lang="ts">
const login = ref<{ requireLogin(): void }>()
const sessionVersion = ref(0)
function requireLogin() { login.value?.requireLogin() }
import { ArrowLeft } from '@lucide/vue'

const props = defineProps<{ label: string; prefix: string; status?: number }>()
defineEmits<{ retry: [] }>()
if (import.meta.server && props.status) setResponseStatus(useRequestEvent()!, props.status === 404 ? 404 : 503)
useHead({ link: [{ rel: 'icon', href: '/zz.svg' }] })
</script>

<template>
  <div class="detail-frame" :class="{ compact: prefix }">
    <div class="detail-page">
      <header class="detail-bar">
        <div class="bound">
          <NuxtLink class="logo" :to="prefix || '/'"><img src="/zz.svg" alt="">掌招福建</NuxtLink>
          <NuxtLink :to="prefix || '/'"><ArrowLeft />返回招聘列表</NuxtLink>
          <MemberLogin ref="login" @changed="sessionVersion++" />
        </div>
      </header>
      <main class="bound">
        <div class="breadcrumb">{{ label }}</div>
        <section v-if="status" class="panel unavailable" role="alert">
          <img src="/empty-search.svg" alt="">
          <h1>{{ status === 404 ? '该招聘信息不存在或已下架' : '暂时无法获取招聘信息' }}</h1>
          <NuxtLink v-if="status === 404" class="primary" :to="prefix || '/'">浏览其他招聘信息</NuxtLink>
          <button v-else type="button" class="primary" @click="$emit('retry')">重新加载</button>
        </section>
        <slot v-else :login="requireLogin" :version="sessionVersion" />
      </main>
    </div>
  </div>
</template>

<style>
.detail-frame{container-type:inline-size}
.detail-frame.compact{max-width:480px;margin:auto}
.detail-page{
  color:var(--ink);min-height:100vh;overflow-wrap:anywhere;padding-bottom:48px
}
.detail-page *{box-sizing:border-box}
.detail-page svg{width:18px;height:18px;flex:none}
.detail-page a{color:inherit;text-decoration:none}
.detail-page a:hover,.detail-page nav a,.detail-page .facts a{color:var(--blue)}
.detail-page .bound{width:var(--wrap);margin:auto}
.detail-bar{background:white;border-bottom:1px solid var(--line)}
.detail-bar .bound,.detail-bar a,.detail-page .headline,.detail-page .facts,.detail-page .facts span,
.detail-page .verified,.detail-page .perks,.detail-page .primary,.detail-page nav,.detail-page .position{
  display:flex;align-items:center;gap:8px
}
.detail-bar .bound{height:72px;gap:26px;color:var(--blue)}
.detail-bar .logo{font-size:22px;font-weight:750;color:var(--ink)}
.detail-bar img{width:37px}
.detail-page .breadcrumb{font-size:14px;color:var(--muted);padding:24px 0 14px}
.detail-page .summary,.detail-page .panel{background:white;border:1px solid var(--line);box-shadow:var(--shadow);border-radius:16px;padding:30px}
.detail-page .summary{
  background:linear-gradient(90deg,white 40%,#ffffff99),url('/river-east.svg') right bottom / auto 100% no-repeat,#edf5ff
}
.detail-page h1,.detail-page h2,.detail-page p{margin:0}
.detail-page h1{font-size:28px;line-height:1.4}
.detail-page h2{font-size:20px;margin-bottom:18px}
.detail-page h2 small{color:var(--blue);margin-left:5px}
.detail-page .headline{justify-content:space-between;flex-wrap:wrap}
.detail-page .pay{color:var(--pay);font-size:24px}
.detail-page .summary .headline{justify-content:flex-start;gap:10px 28px}
.detail-page .facts{margin-top:16px;color:var(--muted);flex-wrap:wrap;gap:10px 26px}
.detail-page .facts svg{color:var(--blue)}
.detail-page .columns{display:grid;grid-template-columns:minmax(0,1fr) 340px;align-items:start;gap:20px;margin-top:20px}
.detail-page .company-columns{grid-template-columns:2fr 3fr}
.detail-page .verified{color:#087666;font-size:14px;gap:5px;margin-bottom:12px}
.detail-page .company-name{font-size:19px;font-weight:bold;display:block;margin-bottom:8px}
.detail-page .company-name svg{margin-right:8px;vertical-align:-2px;color:var(--blue)}
.detail-page p{white-space:pre-wrap;line-height:1.95;color:#415878}
.detail-page footer{border-top:1px solid var(--line);color:var(--muted);font-size:13px;margin-top:26px;padding-top:16px}
.detail-page .perks{flex-wrap:wrap;margin-bottom:18px}
.detail-page .perks span{color:#2158be;background:var(--soft);border-radius:6px;padding:4px 10px;font-size:14px}
.detail-page .primary{justify-content:center;border:0;cursor:pointer;margin-top:22px;background:var(--blue);color:white;border-radius:12px;padding:12px 18px;font:inherit}
.detail-page .primary:hover{background:#174de2;color:white}
.detail-page .position{padding:18px 0;border-top:1px solid var(--line);font-size:17px}
.detail-page .position:last-child{padding-bottom:0}
.detail-page .position>div{flex:1}
.detail-page .position .pay{font-size:16px}
.detail-page .position p{font-size:14px;margin-top:6px;color:var(--muted)}
.detail-page nav{justify-content:center;gap:18px}
.detail-page .unavailable{text-align:center;padding:64px 20px}
.detail-page .unavailable img{width:150px}
.detail-page .unavailable h1{font-size:21px}
.detail-page .unavailable .primary{display:inline-flex}
@container (max-width:800px){
  .detail-page .bound{width:calc(100% - 28px)}
  .detail-bar .bound{height:60px;gap:12px;font-size:13px}
  .detail-bar .logo{font-size:18px;gap:6px}
  .detail-bar img{width:32px}
  .detail-page .columns{grid-template-columns:minmax(0,1fr);gap:14px;margin-top:14px}
  .detail-page .summary,.detail-page .panel{padding:22px 18px;border-radius:16px}
  .detail-page .breadcrumb{padding:16px 0 10px}
  .detail-page .headline,.detail-page .summary .headline{align-items:start;flex-direction:column;gap:4px}
  .detail-page h1{font-size:23px}
  .detail-page h2{font-size:18px;margin-bottom:14px}
  .detail-page .pay{font-size:20px}
  .detail-page .summary .headline{justify-content:flex-start;gap:10px 28px}
.detail-page .facts{gap:8px 16px;font-size:14px}
}
@container (max-width:420px){
  .detail-bar .bound{gap:8px;font-size:12px}
  .detail-bar .logo{font-size:17px}
  .detail-bar img{width:29px}
  .detail-bar a{gap:3px}
  .detail-page .facts:has(svg){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:360px){.detail-bar a svg{display:none}}
</style>
