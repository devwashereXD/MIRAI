import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const ULTRON_API = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/health': ULTRON_API,
      '/brains': ULTRON_API,
      '/brain': ULTRON_API,
      '/chat': ULTRON_API,
      '/plan': ULTRON_API,
      '/execute': ULTRON_API,
      '/confirm': ULTRON_API,
      '/kill-switch': ULTRON_API,
      '/tts': ULTRON_API,
      '/audit': ULTRON_API,
    },
  },
})
