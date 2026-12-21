import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import 'element-plus/dist/index.css'
import './style.css'
import App from './App.vue'
import { allowed, identity, me, type Page } from './core'
import Dashboard from './views/Dashboard.vue'
import Records from './views/Records.vue'
import Login from './views/Login.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Dashboard },
    { path: '/login', component: Login },
    { path: '/training', component: () => import('./views/Training.vue') },
    { path: '/overview', component: Dashboard },
    { path: '/denied', component: { render: () => null } },
    { path: '/:page', component: Records },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
router.beforeEach(async (to) => {
  if (to.path === '/login') return true
  try {
    await identity()
  } catch {
    me.value = undefined
    return '/login'
  }
  const page = to.path.slice(1) as Page
  if (to.path === '/denied') return true
  if (!page) return '/' + (allowed.value[0] || 'denied')
  if (!allowed.value.includes(page)) return '/denied'
})
window.addEventListener('access-changed', () => router.replace('/denied'))
createApp(App).use(router).mount('#app')
