import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    watch: { ignored: ['**/.pytest_cache/**', '**/test-results/**', '**/*.db'] },
    proxy: {
      '/api': process.env.MATIR_HUT_API_PROXY ?? 'http://localhost:8000',
    },
  },
})
