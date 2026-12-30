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

<style scoped>
main {
  max-width: 48rem;
  margin: 12vh auto;
  width: var(--wrap);
  box-sizing: border-box;
  background: linear-gradient(100deg, white 40%, #ffffffb5), url('/river-east.svg') right bottom / auto 100% no-repeat, #e2efff;
  padding: clamp(22px, 5vw, 56px);
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow: var(--shadow);
}
header, nav { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
header, p { color: var(--muted); line-height: 1.8; }
strong { color: var(--blue); }
h1 { font-size: clamp(2rem, 6vw, 2.5rem); margin: 2rem 0 .5rem; }
nav { gap: 6px; margin-top: 2rem; border-top: 1px solid var(--line); padding-top: 1.5rem; }
a { color: var(--ink); text-decoration: none; padding: .65rem .85rem; border-radius: .6rem; }
a:hover { background: var(--soft); }
a.router-link-exact-active { color: white; background: var(--blue); }
</style>
