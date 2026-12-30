<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ArrowUpRight, ChevronRight, Clock3, BriefcaseBusiness, Building2, Radio, Plus } from '@lucide/vue'
import { me, call, sections, canWrite, stamp, type Page, type Row } from '../core'
const metrics = [
  { key: 'jobs', title: '全部岗位', icon: BriefcaseBusiness, tone: 'blue' },
  { key: 'published', title: '在招岗位', icon: Radio, tone: 'green' },
  { key: 'companies', title: '入驻公司', icon: Building2, tone: 'purple' },
  { key: 'pending', title: '待审核公司', icon: Clock3, tone: 'orange' },
]
const quick: Page[] = ['companies', 'categories', 'jobs', 'areas', 'benefits', 'staff', 'roles']
const actions = computed(() => quick.filter((p) => me.value?.permissions[p]))
const data = ref<Row>()
const error = ref(false)
async function load() {
  error.value = false
  try {
    data.value = await call('pages/overview')
  } catch {
    error.value = true
  }
}
onMounted(load)
</script>
<template>
  <div class="welcome">
    <div>
      <h1>你好，{{ me?.name }}</h1>
      <p>掌招福建 · 招聘运营工作台</p>
    </div>
    <img src="../river-east.svg" alt="" />
  </div>
  <div v-if="error" class="empty panel">数据加载失败<button @click="load">重新加载</button></div>
  <div v-else class="metrics">
    <div v-for="m in metrics" :key="m.key" class="metric panel">
      <span :class="['tile', m.tone]"><component :is="m.icon" /></span>
      <div>
        {{ m.title }}<strong>{{ data?.metrics[m.key] ?? '—' }}</strong>
      </div>
    </div>
  </div>
  <div class="grid" :class="{ solo: !me?.permissions.audit }">
    <section v-if="actions.length" class="panel shortcuts">
      <h2>常用操作</h2>
      <RouterLink
        v-for="p in actions"
        :key="p"
        :to="{ path: '/' + p, query: canWrite(p) ? { new: '1' } : {} }"
      >
        <span class="tile blue"><component :is="sections[p].icon" /></span>
        {{ canWrite(p) ? '新增' + sections[p].single : sections[p].title }}
        <Plus v-if="canWrite(p)" /><ArrowUpRight v-else />
      </RouterLink>
    </section>
    <section v-if="me?.permissions.audit" class="panel activity">
      <h2>
        最近操作<RouterLink to="/audit">全部日志 <ChevronRight /></RouterLink>
      </h2>
      <div v-if="!data?.rows.length" class="empty">
        <img src="../empty-search.svg" alt="" /><strong>暂无操作记录</strong>
        <p>管理员保存的更改将在这里显示</p>
      </div>
      <div v-for="r in data?.rows" :key="r.id" class="event">
        <span class="event-icon" aria-hidden="true">
          <component :is="sections[r.target_type as Page]?.icon || Clock3" />
        </span>
        <span>{{ r.actor }} · {{ r.action }}{{ sections[r.target_type as Page]?.single }}
          <strong>{{ r.name }}</strong>
        </span>
        <time>{{ stamp(r.updated_at) }}</time>
      </div>
    </section>
  </div>
</template>
