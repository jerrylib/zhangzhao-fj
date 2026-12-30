<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
defineProps<{ city?: string; compact?: boolean }>()
const config = useRuntimeConfig().public
const sites = [
  { name: '福建人才网', url: config.fujianTalentUrl },
  { name: '福商就业网', url: config.fushangJobsUrl },
].filter(site => /^https?:\/\//i.test(site.url))
</script>

<template>
  <footer class="site-footer" :class="{ compact }">
    <div class="inner">
      <div class="line">
        <NuxtLink class="brand" :to="$route.path.startsWith('/wap') ? '/wap' : '/'">
          <img src="/zz.svg" alt="" width="28" height="28">掌招福建<span v-if="city">· {{ city }}站</span>
        </NuxtLink>
        <nav v-if="sites.length" aria-label="兄弟站点">
          <span>兄弟站点</span>
          <a v-for="site in sites" :key="site.name" :href="site.url" target="_blank" rel="noopener noreferrer">
            {{ site.name }}<ArrowUpRight :size="14" />
          </a>
        </nav>
      </div>
      <div class="line legal">
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
          {{ config.icpNumber || 'ICP备案查询' }}<ArrowUpRight :size="13" />
        </a>
        <NuxtLink to="/company">企业招聘中心</NuxtLink>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer{container-type:inline-size;background:white;border-top:1px solid var(--line);font:14px/1.6 var(--font);color:var(--muted)}
.compact{max-width:480px;margin:auto}
.inner{width:var(--wrap);margin:auto}
.line,nav,a{display:flex;align-items:center}
.line{justify-content:space-between;gap:16px;flex-wrap:wrap;padding:26px 0}
nav{gap:20px;flex-wrap:wrap}
nav span,.legal{color:var(--muted);font-size:13px}
a{gap:4px;color:inherit;text-decoration:none}
.brand{gap:8px;font-size:18px;font-weight:700;color:var(--ink)}
.brand span{font-size:14px;font-weight:400;color:#526987}
a:hover{color:var(--blue)}
.legal{border-top:1px solid #edf1f8;padding:16px 0 22px}
@container (max-width:680px){.line:not(.legal){flex-direction:column;align-items:flex-start;padding:20px 0}nav{gap:10px 16px}}
</style>
