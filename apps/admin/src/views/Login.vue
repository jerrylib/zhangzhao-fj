<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { LockKeyhole, UserRound, ArrowRight, LoaderCircle } from '@lucide/vue'
import { call } from '../core'
const login = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')
const router = useRouter()
async function signIn() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await call('login', { login: login.value.trim(), password: password.value })
    await router.replace('/')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <main class="login-screen">
    <div class="login-card">
      <section class="login-art">
        <div class="brand"><img src="../zz.svg" alt="" />掌招福建</div>
        <h1>招聘运营中心</h1>
        <p>管理岗位、企业与团队权限</p>
        <img class="skyline" src="../river-east.svg" alt="" />
      </section>
      <form @submit.prevent="signIn">
        <div class="brand compact"><img src="../zz.svg" alt="" />掌招福建</div>
        <h2>管理员登录</h2>
        <p>使用分配给你的管理账号进入后台</p>
        <label
          >登录账号<span class="input-icon"
            ><UserRound /><input
              v-model="login"
              placeholder="请输入登录账号"
              required
              maxlength="48"
              autocomplete="username" /></span
        ></label>
        <label
          >登录密码<span class="input-icon"
            ><LockKeyhole /><input
              v-model="password"
              type="password"
              placeholder="请输入密码"
              required
              maxlength="128"
              autocomplete="current-password" /></span
        ></label>
        <div class="login-error" role="alert">{{ error }}</div>
        <button :disabled="pending" class="primary">
          {{ pending ? '正在登录' : '登录后台' }}<LoaderCircle v-if="pending" class="spinner" /><ArrowRight
            v-else
          />
        </button>
      </form>
    </div>
  </main>
</template>
