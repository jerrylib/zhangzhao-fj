export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  runtimeConfig: {
    public: {
      icpNumber: '',
      fujianTalentUrl: '',
      fushangJobsUrl: 'https://jy.fjbu.edu.cn/career/index',
    },
  },
  devtools: { enabled: false },
  vite: {
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.secrets/**', '**/backups/**'] } },
  },
  $production: {
    app: {
      head: {
        script: [
          {
            innerHTML: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
          },
          { async: true, src: 'https://www.googletagmanager.com/gtm.js?id=GTM-WNKH4TKC' },
        ],
      },
    },
    routeRules: {
      '/api/v1/auth': { proxy: 'http://api:3001/api/v1/auth' },
      '/api/v1/auth/**': { proxy: 'http://api:3001/api/v1/auth/**' },
      '/api/v1/discovery': { proxy: 'http://api:3001/api/v1/discovery' },
      '/api/v1/discovery/**': { proxy: 'http://api:3001/api/v1/discovery/**' },
    },
  },
  $development: {
    routeRules: {
      // Avoid forwarding an upstream keep-alive response to a closing dev client.
      '/api/**': { proxy: { to: 'http://127.0.0.1:3001/api/**', headers: { connection: 'close' } } },
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      meta: [{ name: 'robots', content: 'noindex,nofollow' }],
    },
  },
})
