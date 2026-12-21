<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElDialog, ElMessage } from 'element-plus'
import { ChevronRight, ChevronDown, ExternalLink, LogOut, Menu, KeyRound, ShieldAlert, X } from '@lucide/vue'
import { call, me, allowed, groups, sections, message, type Page } from './core'
const router = useRouter()
const route = useRoute()
const page = computed(() => route.path.slice(1) as Page)
const visibleGroups = computed(() =>
  groups
    .map((name) => ({ name, pages: allowed.value.filter((k) => sections[k].group === name) }))
    .filter((g) => g.pages.length),
)
const mobile = ref(false),
  passwordOpen = ref(false),
  account = ref(false)
const old = ref(''),
  password = ref(''),
  confirmation = ref('')
const home = import.meta.env.DEV
  ? 'http://127.0.0.1:3000'
  : location.hostname === '127.0.0.1' || location.hostname === 'localhost'
    ? location.protocol + '//' + location.hostname + ':3000'
    : 'https://www.zhangzhao-fj.com'
watch(page, () => {
  mobile.value = false
  account.value = false
  document.title = (sections[page.value]?.title || '运营后台') + ' · 掌招福建'
})
async function logout() {
  try {
    await call('logout', {})
    me.value = undefined
    await router.replace('/login')
  } catch (e) {
    message(e)
  }
}
async function change() {
  if (password.value !== confirmation.value) return ElMessage.warning('两次新密码不一致')
  try {
    await call('password', { old: old.value, password: password.value })
    passwordOpen.value = false
    me.value = undefined
    await router.replace('/login')
    ElMessage.success('密码已修改，请重新登录')
  } catch (e) {
    message(e)
  }
}
</script>
<template>
  <RouterView v-if="route.path === '/login'" />
  <div v-else-if="me" class="shell" @click="account = false">
    <div v-if="mobile" class="cover" @click="mobile = false"></div>
    <aside :class="{ open: mobile }">
      <div class="brand">
        <img src="./zz.svg" alt="" />掌招福建<button
          class="compact"
          aria-label="收起菜单"
          @click="mobile = false"
        >
          <X />
        </button>
      </div>
      <nav>
        <section v-for="g in visibleGroups" :key="g.name">
          <small>{{ g.name }}</small>
          <RouterLink v-for="p in g.pages" :key="p" :to="'/' + p"
            ><component :is="sections[p].icon" />{{ sections[p].title }}</RouterLink
          >
        </section>
      </nav>
      <a class="visit" :href="home" target="_blank" rel="noopener"><ExternalLink />访问招聘官网</a>
    </aside>
    <div class="workspace">
      <header>
        <button class="compact" aria-label="展开菜单" @click="mobile = true"><Menu /></button>
        <div class="crumb">
          运营后台 <ChevronRight /> <span>{{ sections[page]?.title || '访问受限' }}</span>
        </div>
        <div class="account">
          <button class="account-button" @click.stop="account = !account">
            <span class="avatar">{{ me.name[0] }}</span
            ><span class="account-name"
              >{{ me.name
              }}<small>{{ me.root ? '全站管理' : me.roles.join('、') || '未分配角色' }}</small></span
            ><ChevronDown />
          </button>
          <div v-if="account" class="account-menu">
            <button @click="passwordOpen = true"><KeyRound />修改密码</button>
            <button @click="logout"><LogOut />退出登录</button>
          </div>
        </div>
      </header>
      <main class="content">
        <div v-if="route.path === '/denied'" class="panel empty">
          <ShieldAlert />
          <h2>没有访问权限</h2>
          <p>请联系超级管理员分配页面权限。</p>
          <RouterLink v-if="allowed.length" to="/">返回可用页面</RouterLink>
        </div>
        <RouterView v-else :key="route.path" />
      </main>
    </div>
    <ElDialog
      v-model="passwordOpen"
      title="修改密码"
      width="min(420px,92vw)"
      @closed="old = password = confirmation = ''"
    >
      <form class="stack" @submit.prevent="change">
        <label
          >当前密码<input v-model="old" type="password" required autocomplete="current-password"
        /></label>
        <label
          >新密码<input
            v-model="password"
            type="password"
            minlength="10"
            maxlength="128"
            placeholder="至少 10 位"
            required
            autocomplete="new-password"
        /></label>
        <label
          >确认新密码<input v-model="confirmation" type="password" required autocomplete="new-password"
        /></label>
        <button class="primary">保存并重新登录</button>
      </form>
    </ElDialog>
  </div>
</template>
