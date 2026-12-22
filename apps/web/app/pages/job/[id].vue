<script setup lang="ts">
import { ArrowUpRight, BadgeCheck, BriefcaseBusiness, Building2, GraduationCap, MapPin, Timer } from '@lucide/vue'
import { experience, salary, workLabels, type JobDetail } from '~/utils/recruitment'

definePageMeta({ alias: ['/wap/job/:id'] })
const devLogin = import.meta.dev
const route = useRoute()
const prefix = route.path.startsWith('/wap/') ? '/wap' : ''
const id = String(route.params.id)
const { data: job, error, refresh } = await useFetch<JobDetail>(
  '/api/v1/discovery/jobs/' + (/^[a-f0-9-]{36}$/i.test(id) ? id : 'invalid'), { retry: 0 })
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'Asia/Shanghai' })
useHead({ title: () => job.value ? job.value.title + ' · ' + job.value.company + ' · 掌招福建' : '岗位详情 · 掌招福建' })
</script>

<template>
  <RecruitmentDetail v-slot="{ login, version }" label="岗位详情" :prefix="prefix" :status="error?.statusCode" @retry="refresh()">
    <template v-if="job">
      <header class="summary">
        <div class="headline">
          <h1>{{ job.title }}</h1>
          <strong class="pay">{{ salary(job) }}</strong>
        </div>
        <div class="facts">
          <span><MapPin />{{ [job.city, job.area].filter(Boolean).join(' · ') }}</span>
          <span><BriefcaseBusiness />{{ workLabels[job.work_type] }}</span>
          <span><Timer />{{ experience(job.experience_months) }}</span>
          <span><GraduationCap />{{ job.education || '学历不限' }}</span>
        </div>
      </header>
      <div class="columns">
        <article class="panel">
          <h2>职位描述</h2>
          <div v-if="job.benefits.length" class="perks">
            <span v-for="benefit in job.benefits" :key="benefit">{{ benefit }}</span>
          </div>
          <p>{{ job.description }}</p>
          <footer>{{ job.category }} · {{ date.format(new Date(job.published_at)) }}发布</footer>
          <JobPublisher v-if="devLogin" :key="job.id + version" :job="job" @login="login" />
        </article>
        <aside class="panel">
          <div class="verified"><BadgeCheck />已认证企业</div>
          <NuxtLink class="company-name" :to="prefix + '/company/' + job.company_id">
            <Building2 />{{ job.company }}
          </NuxtLink>
          <p>{{ [job.industry, job.size_band].filter(Boolean).join(' · ') }}</p>
          <NuxtLink class="primary" :to="prefix + '/company/' + job.company_id">
            查看企业及在招岗位 <ArrowUpRight />
          </NuxtLink>
        </aside>
      </div>
    </template>
  </RecruitmentDetail>
</template>
