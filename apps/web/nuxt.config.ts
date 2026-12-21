export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  vite: {
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.secrets/**', '**/backups/**'] } },
  },
  $production: {
    routeRules: {
      '/api/v1/discovery': { proxy: 'http://api:3001/api/v1/discovery' },
    },
  },
  $development: {
    routeRules: {
      '/api/**': { proxy: 'http://127.0.0.1:3001/api/**' },
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      meta: [{ name: 'robots', content: 'noindex,nofollow' }],
    },
  },
})
