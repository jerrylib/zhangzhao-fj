<script setup lang="ts">
const props = defineProps<{ title: string; description: string }>()
useHead({ title: () => props.title + ' · 福州站开发预览' })
</script>

<template>
  <main>
    <header><strong>福州站</strong>开发预览</header>
    <h1>{{ title }}</h1>
    <p>{{ description }}</p>
    <nav aria-label="切换预览页面">
      <NuxtLink to="/">电脑端</NuxtLink>
      <NuxtLink to="/wap">手机端</NuxtLink>
      <NuxtLink to="/company">企业中心</NuxtLink>
    </nav>
  </main>
</template>

<style>
body {
  margin: 0;
  font-family: system-ui, sans-serif;
  background: #f4f8f8;
  color: #173337;
}
main {
  max-width: 44rem;
  margin: 15vh auto;
  padding: 0 1.5rem;
}
header, nav { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
header, p { color: #516b70; line-height: 1.8; }
strong { color: #007469; }
h1 { font-size: clamp(2rem, 6vw, 3.5rem); margin: 2rem 0 .5rem; }
nav { margin-top: 3rem; border-top: 1px solid #ccdcdb; padding-top: 1.5rem; }
a { color: #35575b; text-decoration: none; padding: .65rem .85rem; border-radius: .6rem; }
a:hover { background: #deeeea; }
a.router-link-exact-active { color: white; background: #007469; }
</style>
