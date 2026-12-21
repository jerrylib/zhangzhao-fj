import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.secrets/**', '**/backups/**'] },
    proxy: {
      '/api/': { target: process.env.ADMIN_DEV_API || 'http://127.0.0.1:3001', changeOrigin: true },
    },
  },
})
