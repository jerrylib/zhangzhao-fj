<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElTable, ElTableColumn, ElButton, ElSelect, ElOption } from 'element-plus'
import { call, message, stamp } from '../core'
type Person = { name:string; contact:string; account:string|null; suffix:string; created:number }
type Course = { id:number; title:string; fee:number; people:Person[] }
const courses = ref<Course[]>([])
const id = ref<number>()
const current = computed(() => courses.value.find(c => c.id === id.value))
const loading = ref(false)
async function refresh() {
  loading.value = true
  try {
    courses.value = await call<Course[]>('training')
    if (!current.value) id.value = courses.value[0]?.id
  } catch (e) {
    courses.value = []
    message(e)
  } finally { loading.value = false }
}
onMounted(refresh)
</script>
<template>
  <section class="panel training">
    <div class="toolbar-training">
      <ElSelect v-model="id" aria-label="选择培训班" style="width:280px" placeholder="选择培训班">
        <ElOption v-for="c in courses" :key="c.id" :value="c.id" :label="c.title + '（' + c.people.length + ' 人）'"/>
      </ElSelect>
      <ElButton :loading="loading" @click="refresh">刷新名单</ElButton>
    </div>
    <template v-if="current">
      <h3>{{ current.title }} · {{ current.fee ? '¥' + current.fee : '免费培训' }}</h3>
      <ElTable :data="current.people" empty-text="该培训班暂无报名">
        <ElTableColumn prop="name" label="报名姓名" min-width="120"/>
        <ElTableColumn label="登录账号" min-width="150">
          <template #default="{row}">{{ row.account || '手机尾号 ' + row.suffix }}</template>
        </ElTableColumn>
        <ElTableColumn prop="contact" label="联系手机" min-width="150"/>
        <ElTableColumn label="报名时间" min-width="180">
          <template #default="{row}">{{ stamp(new Date(row.created).toISOString()) }}</template>
        </ElTableColumn>
      </ElTable>
    </template>
  </section>
</template>
<style scoped>
.training{padding:24px}
.toolbar-training{display:flex;gap:12px;flex-wrap:wrap}
</style>
