<template>
  <NuxtPage />
  <SiteFooter v-if="!['/', '/wap', '/wap/'].includes($route.path)" :compact="$route.path.startsWith('/wap/')" />
</template>

<style>
:root {
  --blue: #215bea;
  --ink: #14294c;
  --muted: #566780;
  --line: #e1e8f3;
  --canvas: #f3f6fc;
  --soft: #edf4ff;
  --pay: #c64019;
  --shadow: 0 4px 16px #233f7910;
  --wrap: min(1180px, 91%);
  --font: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
body {
  margin: 0;
  font: 15px/1.55 var(--font);
  font-variant-numeric: tabular-nums;
  background: var(--canvas);
  color: var(--ink);
}
:where(button, a, select, input, textarea):focus-visible {
  outline: 3px solid #2663d6;
  outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0s !important; animation-duration: 0s !important; }
}
</style>
