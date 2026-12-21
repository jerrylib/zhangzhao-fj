<script setup lang="ts">
import { BadgeCheck, ChevronRight } from '@lucide/vue'
import { experience, salary, workLabels, type CompanyDetail } from '~/utils/recruitment'

definePageMeta({ alias: ['/wap/company/:id'], key: route => route.path + '?' + route.query.page })
const route = useRoute()
const prefix = route.path.startsWith('/wap/') ? '/wap' : ''
const id = String(route.params.id)
const page = Number(route.query.page)
const { data: company, error, refresh } = await useFetch<CompanyDetail>(
  '/api/v1/discovery/companies/' + (/^[a-f0-9-]{36}$/i.test(id) ? id : 'invalid'),
  { query: { page: Number.isInteger(page) && page > 0 && page <= 10000 ? page : 1 }, retry: 0 })
useHead({ title: () => (company.value?.company || '企业详情') + ' · 掌招福建' })
</script>

<template>
  <RecruitmentDetail label="企业详情" :prefix="prefix" :status="error?.statusCode" @retry="refresh()">
    <template v-if="company">
      <header class="summary">
        <div class="verified"><BadgeCheck />已认证企业</div>
        <h1>{{ company.company }}</h1>
        <div class="facts">
          <span v-if="company.industry">{{ company.industry }}</span>
          <span v-if="company.size_band">{{ company.size_band }}</span>
          <a href="#openings">{{ company.openings }} 个在招岗位</a>
        </div>
      </header>
      <div class="columns company-columns">
        <article class="panel">
          <h2>企业介绍</h2>
          <p>{{ company.intro || '该企业暂未填写介绍。' }}</p>
        </article>
        <section id="openings" class="panel">
          <h2>在招岗位 <small>{{ company.openings }}</small></h2>
          <NuxtLink v-for="job in company.jobs" :key="job.id" class="position" :to="prefix + '/job/' + job.id" no-prefetch>
            <div>
              <div class="headline"><strong>{{ job.title }}</strong><b class="pay">{{ salary(job) }}</b></div>
              <p>{{ [job.city, job.area, workLabels[job.work_type], experience(job.experience_months), job.education].filter(Boolean).join(' · ') }}</p>
            </div>
            <ChevronRight />
          </NuxtLink>
          <nav v-if="company.page > 1 || company.hasMore" aria-label="岗位翻页">
            <NuxtLink v-if="company.page > 1" :to="{ query: { page: company.page - 1 }, hash: '#openings' }">上一页</NuxtLink>
            第 {{ company.page }} 页
            <NuxtLink v-if="company.hasMore" :to="{ query: { page: company.page + 1 }, hash: '#openings' }">下一页</NuxtLink>
          </nav>
        </section>
      </div>
    </template>
  </RecruitmentDetail>
</template>
