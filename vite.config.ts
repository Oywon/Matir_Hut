import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { brandDefaults } from './src/config/defaults.ts'

let title = ''

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'public-brand',
    config(_, { mode }) {
      const env = loadEnv(mode, process.cwd(), '')
      const names = Object.keys(brandDefaults) as (keyof typeof brandDefaults)[]
      const values = Object.fromEntries(names.map(name => [name, env[name] || env['VITE_' + name] || brandDefaults[name]]))
      title = [values.BRAND_NAME_BN, values.BRAND_NAME_EN].join(' · ')
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      return { define: Object.fromEntries(names.map(name => [
        'import.meta.env.VITE_' + name, JSON.stringify(values[name] || ''),
      ])) }
    },
    transformIndexHtml(html) {
      return html.replace('__MARKET_TITLE__', () => title)
    },
  }],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
