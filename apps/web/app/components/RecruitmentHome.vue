<script setup lang="ts">
import { ArrowRight, BriefcaseBusiness, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, MapPin, Menu, RotateCw, Search, SlidersHorizontal, Smartphone, X } from '@lucide/vue'

type Place = {id: string; name: string}
type Site = Place & {slug: string}
type WorkType = 'full_time' | 'part_time' | 'intern' | 'temporary'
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
const labels = { full_time: '全职工作', part_time: '兼职工作', intern: '实习岗位', temporary: '短期用工' }
const tabs = { recommended: '推荐职位', latest: '最新发布', companies: '在招企业' }
const initial = { city: 'fuzhou', mode: 'jobs', sort: 'recommended', q: '', area: '', category: '', type: '', page: 1 }
const filters = ref({ ...initial })
const keyword = ref('')
const searchMode = ref('jobs')
const open = ref('')
const section = ref<HTMLElement>()
const detail = ref<HTMLDialogElement>()
const selection = ref<Listing>()
const { data, status, refresh } = await useFetch<Result>('/api/v1/discovery', { query: filters, retry: 0 })
const city = computed(() => data.value?.site.name || '')
const tab = computed(() => filters.value.mode === 'companies' ? 'companies' : filters.value.sort)
const hasFilter = computed(() => !!(filters.value.type || filters.value.q || filters.value.area || filters.value.category))
const emptyLabel = computed(() => filters.value.mode === 'companies' ? '在招企业' : '在招职位')
const areaName = computed(() => data.value?.areas.find(a => a.id === filters.value.area)?.name || city.value + '全域')
const categoryName = computed(() => data.value?.categories.find(c => c.id === filters.value.category)?.name || '全部职位类别')
const caption = computed(() => filters.value.type ? labels[filters.value.type as WorkType] : '')
const onWap = useRoute().path.startsWith('/wap')
useHead({ title: () => (city.value ? city.value + '招聘' : '本地招聘') + ' · 掌招福建', link: [{rel: 'icon', href: '/zz.svg'}] })

function toggle(name: string) {
  open.value = open.value === name ? '' : name
}
function navigate(changes: Partial<typeof initial>, scroll = true) {
  open.value = ''
  filters.value = { ...filters.value, page: 1, ...changes }
  searchMode.value = filters.value.mode
  if (scroll) section.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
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
function show(item: Listing) {
  selection.value = item
  detail.value?.showModal()
}
function salary(row: Listing) {
  const unit = ({month:'月',day:'天',hour:'小时',piece:'件'} as Record<string,string>)[row.salary_unit || '']
  if (!unit || row.salary_min == null || row.salary_max == null) return '薪资面议'
  const low = row.salary_min / 100
  const high = row.salary_max / 100
  return (low === high ? low : low + '–' + high) + ' 元/' + unit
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
          <button :class="{current:!hasFilter && tab==='recommended'}" @click="reset(true)">首页</button>
          <button :class="{current:tab==='latest' && !filters.type}" @click="navigate({mode:'jobs', type:'',sort:'latest'})">找工作</button>
          <button :class="{current:tab==='companies'}" @click="selectTab('companies')">找企业</button>
          <button :class="{current:filters.type==='part_time' && tab!=='companies'}" @click="chooseType('part_time')">兼职</button>
          <button :class="{current:filters.type==='intern' && tab!=='companies'}" @click="chooseType('intern')">实习</button>
          <a class="mobile-only" href="/company">企业招聘中心</a>
        </nav>
        <div class="links">
          <a class="row" :href="onWap ? '/' : '/wap'"><Smartphone :size="17"/>{{ onWap ? '电脑版' : '手机版' }}</a>
          <a href="/company" class="employer row"><BriefcaseBusiness :size="17"/>我要招聘</a>
        </div>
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
        <section v-if="data" aria-label="按用工类型筛选" class="quick">
          <button v-for="type in data.workTypes" :key="type" :class="type" :aria-pressed="filters.type===type" @click="chooseType(type)">
            <img :src="'/'+type+'.svg'" alt=""><strong>{{ labels[type] }}</strong><ChevronRight :size="18"/>
          </button>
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
            <button v-for="item in data.items" :key="item.id" class="listing" @click="show(item)">
              <span class="cardtop"><strong>{{ item.title || item.company }}</strong><b>{{ item.title ? salary(item) : item.openings+' 个职位' }}</b></span>
              <span v-if="item.title">{{ [city,item.area,item.education,item.work_type && labels[item.work_type]].filter(Boolean).join(' · ') }}</span>
              <span v-else>{{ [item.industry,item.size_band].filter(Boolean).join(' · ') }}</span>
              <span class="tags"><small v-for="text in (item.benefits || item.titles)?.slice(0,3)" :key="text">{{ text }}</small></span>
              <span class="cardfoot row"><Building2 :size="16"/>{{ item.title ? item.company : '企业简介' }}<ArrowRight :size="16"/></span>
            </button>
          </div>
          <div v-if="data && (data.page>1 || data.hasMore)" class="pager row">
            <button aria-label="上一页" :disabled="data.page<=1" @click="navigate({page:data.page-1})"><ChevronLeft/></button>
            第 {{ data.page }} 页
            <button aria-label="下一页" :disabled="!data.hasMore" @click="navigate({page:data.page+1})"><ChevronRight/></button>
          </div>
        </section>
      </div>
    </main>
    <footer class="wrap"><span>掌招福建 · {{ city }}站</span><a href="/company">企业招聘中心 <ChevronRight :size="14"/></a></footer>
    <dialog ref="detail" @click.self="detail?.close()">
      <article v-if="selection">
        <button class="close" aria-label="关闭详情" @click="detail?.close()"><X/></button>
        <h2>{{ selection.title || selection.company }}</h2>
        <template v-if="selection.title">
          <b>{{ salary(selection) }}</b>
          <p>{{ [selection.company,city,selection.area,selection.education,selection.experience_months ? selection.experience_months+' 个月经验' : '',selection.work_type && labels[selection.work_type]].filter(Boolean).join(' · ') }}</p>
          <p>{{ selection.benefits?.join(' · ') }}</p>
          <p>{{ selection.description }}</p>
        </template>
        <template v-else>
          <p>{{ [selection.industry,selection.size_band].filter(Boolean).join(' · ') }}</p>
          <p>{{ selection.intro }}</p>
          <strong>在招职位 · {{ selection.openings }}</strong><p>{{ selection.titles?.join('、') }}</p>
        </template>
      </article>
    </dialog>
  </div>
  </div>
</template>

<style scoped src="./recruitment.css"></style>

<style>body { margin: 0; }</style>
