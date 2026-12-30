<script setup lang="ts">
import { ArrowRight, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, MapPin, Menu, RotateCw, Search, SlidersHorizontal, X } from '@lucide/vue'
import { salary, workLabels as labels, type WorkType } from '~/utils/recruitment'

type Place = {id: string; name: string}
type Site = Place & {slug: string}
type Listing = {
  id: string; company: string; industry?: string; title?: string; description?: string
  education?: string; experience_months?: number; area?: string; benefits?: string[]
  salary_min?: number; salary_max?: number; salary_unit?: string; pinned?: boolean
  size_band?: string; intro?: string; titles?: string[]; openings?: number; work_type?: WorkType
}
interface Result {
  site: Site; cities: Site[]; areas: Place[]; categories: Place[]
  workTypes: WorkType[]; mode: string; page: number; hasMore: boolean; items: Listing[]
}
const tabs = { recommended: '推荐职位', latest: '最新发布', companies: '在招企业' }
const initial = { city: 'fuzhou', mode: 'jobs', sort: 'recommended', q: '', area: '', category: '', type: '', page: 1 }
const route = useRoute()
const navItems = { home: '首页', jobs: '找工作', companies: '找企业', part_time: '兼职', intern: '实习' }
const quickWorkTypes = ['full_time', 'part_time', 'intern'] as const
type NavKey = keyof typeof navItems
const filters = computed(() => {
  const value = (key: string) => {
    const raw = route.query[key]
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const id = (key: string) => /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value(key)) ? value(key) : ''
  const target = value('tab')
  const type = target === 'part_time' || target === 'intern' ? target : value('type')
  const page = Number(value('page'))
  return {
    city: /^[a-z0-9_-]{1,40}$/i.test(value('city')) ? value('city') : initial.city,
    mode: target === 'companies' ? 'companies' : 'jobs',
    sort: target === 'jobs' || value('sort') === 'latest' ? 'latest' : initial.sort,
    type: Object.hasOwn(labels, type) ? type : '',
    area: id('area'), category: id('category'), q: value('q').slice(0, 100),
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
  }
})
function activeNav(state: typeof initial): NavKey {
  if (state.mode === 'companies') return 'companies'
  if (state.type === 'part_time' || state.type === 'intern') return state.type
  return state.sort === 'latest' ? 'jobs' : 'home'
}
const currentNav = computed(() => activeNav(filters.value))
const keyword = ref(filters.value.q)
const searchMode = ref(filters.value.mode)
const open = ref('')
const section = ref<HTMLElement>()
const { data, status, refresh } = await useFetch<Result>('/api/v1/discovery', { query: filters, retry: 0 })
const city = computed(() => data.value?.site.name || '')
const tab = computed(() => filters.value.mode === 'companies' ? 'companies' : filters.value.sort)
const hasFilter = computed(() => !!(filters.value.type || filters.value.q || filters.value.area || filters.value.category))
const emptyLabel = computed(() => filters.value.mode === 'companies' ? '在招企业' : '在招职位')
const areaName = computed(() => data.value?.areas.find(a => a.id === filters.value.area)?.name || city.value + '全域')
const categoryName = computed(() => data.value?.categories.find(c => c.id === filters.value.category)?.name || '全部职位类别')
const caption = computed(() => filters.value.type ? labels[filters.value.type as WorkType] : '')
const onWap = route.path.startsWith('/wap')
watch(filters, (next, prev) => {
  if (next.q !== prev.q) keyword.value = next.q
  searchMode.value = next.mode
  open.value = ''
})
useHead({ title: () => (city.value ? city.value + '招聘' : '本地招聘') + ' · 掌招福建', link: [{rel: 'icon', href: '/zz.svg'}] })

function toggle(name: string) {
  open.value = open.value === name ? '' : name
}
function destination(changes: Partial<typeof initial>) {
  const next = { ...filters.value, page: 1, ...changes }
  const target = activeNav(next)
  const query = { ...route.query }
  for (const key of ['tab', 'city', 'sort', 'type', 'area', 'category', 'q', 'page']) delete query[key]
  if (target !== 'home') query.tab = target
  if (next.city !== initial.city) query.city = next.city
  if (next.sort === 'latest' && target !== 'jobs') query.sort = next.sort
  if (next.type && target !== next.type) query.type = next.type
  if (next.area) query.area = next.area
  if (next.category) query.category = next.category
  if (next.q) query.q = next.q
  if (next.page > 1) query.page = String(next.page)
  return { path: route.path, query }
}
function navTarget(key: NavKey) {
  if (key === 'home') return destination({ ...initial, city: filters.value.city })
  if (key === 'jobs') return destination({ mode: 'jobs', type: '', sort: 'latest' })
  if (key === 'companies') return destination({ mode: 'companies', type: '', sort: 'recommended' })
  return destination({ mode: 'jobs', type: key, sort: 'recommended' })
}
function onNavClick(key: NavKey, event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if (key === 'home') {
    keyword.value = ''
    searchMode.value = initial.mode
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  afterClick(key !== 'home')
}
function afterClick(scroll: boolean) {
  open.value = ''
  if (scroll) section.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function navigate(changes: Partial<typeof initial>, scroll = true) {
  afterClick(scroll)
  return navigateTo(destination(changes))
}
function reset(home = false) {
  keyword.value = ''
  navigate({ ...initial, city: filters.value.city }, !home)
  if (home) window.scrollTo({ top: 0, behavior: 'smooth' })
}
function chooseType(key: string) {
  navigate({ type: filters.value.type === key ? '' : key, mode: 'jobs' })
}
function selectTab(key: string) {
  navigate(key === 'companies' ? { mode: 'companies' } : { sort: key, mode: 'jobs' })
}
function search() {
  navigate({ q: keyword.value.trim(), mode: searchMode.value })
}
function closeOutside(e: MouseEvent) {
  if (!e.composedPath().some(el => el instanceof Element && el.hasAttribute('data-picker'))) open.value = ''
}
function escapeMenu(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = ''
}
onMounted(() => {
  document.addEventListener('click', closeOutside)
  document.addEventListener('keydown', escapeMenu)
})
onUnmounted(() => {
  document.removeEventListener('click', closeOutside)
  document.removeEventListener('keydown', escapeMenu)
})
</script>

<template>
  <div class="viewport" :class="{ handset: onWap }">
  <div class="portal">
    <header class="mast">
      <div class="wrap bar">
        <button class="brand" aria-label="掌招福建首页" @click="reset(true)"><img src="/zz.svg" alt="">掌招福建</button>
        <div class="picker place" data-picker>
          <button class="row" :aria-expanded="open==='city'" @click="toggle('city')"><MapPin :size="17"/>{{ city || '城市' }}<ChevronDown :size="14"/></button>
          <div v-if="open==='city'" class="drop">
            <button v-for="s in data?.cities" :key="s.id" @click="navigate({city:s.slug,area:''},false)">{{ s.name }}<Check v-if="s.slug===filters.city" :size="16"/></button>
            <small v-if="!data">暂无可选城市</small>
          </div>
        </div>
        <nav :class="{expanded:open==='nav'}" aria-label="主导航">
          <NuxtLink v-for="(label, key) in navItems" :key="key" class="nav-link" :to="navTarget(key)"
            :class="{ current: currentNav === key }" :aria-current="currentNav === key ? 'page' : undefined"
            @click="onNavClick(key, $event)">{{ label }}</NuxtLink>
          <a class="mobile-only" href="/company">企业招聘中心</a>
        </nav>
        <MemberLogin profile />
        <button data-picker class="menu mobile-only" aria-label="导航菜单" :aria-expanded="open==='nav'" @click="toggle('nav')"><X v-if="open==='nav'"/><Menu v-else/></button>
      </div>
    </header>
    <main>
      <section class="hero">
        <div class="scene"><img class="west" src="/river-west.svg" alt=""><img class="east" src="/river-east.svg" alt=""></div>
        <div class="center">
          <h1>{{ city ? '在' + city + '，' : '' }}找一份<span>好工作<svg viewBox="0 0 160 14" aria-hidden="true"><path d="M3 11 Q65 -5 156 5 Q160 6 156 10 Q81 5 7 14Z" fill="#ffbf46"/></svg></span></h1>
          <p>本地招聘 · 让好工作离你更近</p>
          <form class="search" role="search" @submit.prevent="search">
            <div class="picker scope" data-picker>
              <button type="button" class="row" :aria-expanded="open==='mode'" @click="toggle('mode')">{{ searchMode==='jobs'?'职位':'企业' }} <ChevronDown :size="15"/></button>
              <div v-if="open==='mode'" class="drop">
                <button type="button" @click="searchMode='jobs';open=''">职位</button>
                <button type="button" @click="searchMode='companies';open=''">企业</button>
              </div>
            </div>
            <label class="input row"><Search :size="20"/><input v-model="keyword" maxlength="100" type="search" aria-label="搜索关键词" :placeholder="searchMode==='jobs'?'搜索职位、公司或关键词':'搜索企业名称'"></label>
            <div data-picker class="picker area">
              <button type="button" class="row" :aria-expanded="open==='area'" @click="toggle('area')"><MapPin :size="18"/><span>{{ areaName }}</span><ChevronDown :size="15"/></button>
              <div v-if="open==='area'" class="drop">
                <button type="button" @click="navigate({area:''},false)">{{ city }}全域</button>
                <button v-for="a in data?.areas" :key="a.id" type="button" @click="navigate({area:a.id},false)">{{ a.name }}</button>
              </div>
            </div>
            <button class="submit" type="submit">搜索<span>{{ searchMode==='jobs'?'职位':'企业' }}</span></button>
          </form>
        </div>
      </section>
      <div class="wrap body">
        <section aria-label="快捷入口" class="quick">
          <button v-for="type in quickWorkTypes" :key="type" :class="type" :aria-pressed="filters.type===type" @click="chooseType(type)">
            <img :src="'/'+type+'.svg'" alt=""><strong>{{ labels[type] }}</strong><ChevronRight :size="18"/>
          </button>
          <NuxtLink class="training" :to="onWap ? '/wap/training' : '/training'">
            <img src="/temporary.svg" alt=""><strong>培训报名</strong><ChevronRight :size="18"/>
          </NuxtLink>
        </section>
        <section ref="section" class="board" aria-label="招聘信息" :aria-busy="status==='pending'">
          <div class="tools">
            <div class="tabs">
              <button v-for="(name,key) in tabs" :key="key" :class="{selected:key===tab}" :aria-pressed="key===tab" @click="selectTab(key)">{{ name }}</button>
            </div>
            <div data-picker class="picker filter">
              <button class="row" aria-label="筛选职位类别和地区" :aria-expanded="open==='filter'" @click="toggle('filter')"><SlidersHorizontal :size="17"/><span>条件筛选</span></button>
              <div v-if="open==='filter'" class="drop filters">
                <label>工作区域<select :value="filters.area" @change="navigate({area:($event.target as HTMLSelectElement).value},false)">
                  <option value="">{{ city }}全域</option><option v-for="a in data?.areas" :key="a.id" :value="a.id">{{ a.name }}</option>
                </select></label>
                <label>职位类别<select :value="filters.category" @change="navigate({category:($event.target as HTMLSelectElement).value},false)">
                  <option value="">全部职位类别</option><option v-for="c in data?.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
                </select></label>
                <label>用工类型<select :value="filters.type" @change="navigate({type:($event.target as HTMLSelectElement).value},false)">
                  <option value="">全部类型</option><option v-for="t in data?.workTypes" :key="t" :value="t">{{ labels[t] }}</option>
                </select></label>
                <button @click="reset()">清空条件<RotateCw :size="15"/></button>
              </div>
            </div>
          </div>
          <div v-if="hasFilter" class="chips row">
            <button v-if="filters.q" @click="keyword='';navigate({q:''},false)">{{ filters.q }} <X :size="14"/></button>
            <button v-if="filters.type" @click="navigate({type:''},false)">{{ caption }} <X :size="14"/></button>
            <button v-if="filters.category" @click="navigate({category:''},false)">{{ categoryName }} <X :size="14"/></button>
            <button v-if="filters.area" @click="navigate({area:''},false)">{{ areaName }} <X :size="14"/></button>
          </div>
          <div v-if="status==='pending'" class="blank" role="status"><RotateCw class="spin"/>正在查询…</div>
          <div v-else-if="status==='error' || !data" class="blank" role="alert">
            <strong>暂时无法获取招聘信息</strong><button class="retry" @click="refresh()">重新加载</button>
          </div>
          <div v-else-if="!data.items.length" class="blank" role="status">
            <img alt="" src="/empty-search.svg">
            <strong>{{ hasFilter?'没有符合条件的'+(filters.mode==='jobs'?'职位':'企业'):'暂无'+emptyLabel }}</strong>
            <p>{{ hasFilter ? '换个关键词或放宽筛选条件试试' : '新的招聘信息将在这里展示' }}</p>
            <button v-if="hasFilter" class="retry" @click="reset()">清空筛选条件</button>
          </div>
          <div v-else class="cards">
            <NuxtLink v-for="item in data.items" :key="item.id" class="listing" no-prefetch
              :to="(onWap ? '/wap' : '') + (data.mode === 'companies' ? '/company/' : '/job/') + item.id">
              <span class="cardtop"><strong>{{ item.title || item.company }}</strong><b>{{ item.title ? salary(item) : item.openings+' 个职位' }}</b></span>
              <span v-if="item.title" class="meta row">
                <span class="row"><MapPin :size="15" aria-hidden="true"/>{{ [city,item.area].filter(Boolean).join(' · ') }}</span>
                <span v-if="item.education">{{ item.education }}</span>
                <span v-if="item.work_type">{{ labels[item.work_type] }}</span>
              </span>
              <span v-else>{{ [item.industry,item.size_band].filter(Boolean).join(' · ') }}</span>
              <span v-if="(item.benefits || item.titles)?.length" class="tags"><small v-for="text in (item.benefits || item.titles)?.slice(0,3)" :key="text">{{ text }}</small></span>
              <span class="cardfoot row"><Building2 :size="16"/>{{ item.title ? item.company : '企业简介' }}<ArrowRight :size="16"/></span>
            </NuxtLink>
          </div>
          <div v-if="data && (data.page>1 || data.hasMore)" class="pager row">
            <button aria-label="上一页" :disabled="data.page<=1" @click="navigate({page:data.page-1})"><ChevronLeft/></button>
            第 {{ data.page }} 页
            <button aria-label="下一页" :disabled="!data.hasMore" @click="navigate({page:data.page+1})"><ChevronRight/></button>
          </div>
        </section>
      </div>
    </main>
  </div>
  <SiteFooter :city="city" />
  </div>
</template>

<style scoped src="./recruitment.css"></style>
