import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'showcase-entry-pages',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        // Static hosts can serve deep links even without a history fallback.
        const entry = bundle['index.html']
        if (entry?.type !== 'asset') this.error('Missing application index.html')
        for (const route of [
          'login', 'market', 'demo', 'dashboard', 'register', 'app', 'join',
          'farmer/sale', 'farmer/price', 'farmer/bulk', 'farmer/lots',
          'buyer/lots', 'buyer/pending', 'buyer/appeals',
        ]) {
          this.emitFile({ type: 'asset', fileName: route + '/index.html', source: entry.source })
        }
      },
    },
  ],
  server: {
    watch: { ignored: ['**/.pytest_cache/**', '**/test-results/**', '**/*.db'] },
    proxy: {
      '/api': process.env.MATIR_HUT_API_PROXY ?? 'http://localhost:8000',
    },
  },
})
