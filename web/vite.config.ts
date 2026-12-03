import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 开发期把控制面接口代理到本地 MCS（poetry run uvicorn meeting.main:app --port 18000）
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 8010,
    strictPort: true,
    proxy: {
      '/mcs-api': 'http://127.0.0.1:18000',
      '/health': 'http://127.0.0.1:18000',
    },
  },
})
