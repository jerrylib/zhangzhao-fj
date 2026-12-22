<template>
  <NuxtPage />
  <SiteFooter v-if="!['/', '/wap', '/wap/'].includes($route.path)" :compact="$route.path.startsWith('/wap/')" />
</template>

<style>body { margin: 0; }</style>
