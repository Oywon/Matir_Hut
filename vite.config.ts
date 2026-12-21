import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { brandDefaults } from './src/config/defaults.ts'

let title = ''
let name = ''

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'public-brand',
    config(_, { mode }) {
      const env = loadEnv(mode, process.cwd(), '')
      const names = Object.keys(brandDefaults) as (keyof typeof brandDefaults)[]
      const values = Object.fromEntries(names.map(name => [name, env[name] || env['VITE_' + name] || brandDefaults[name]]))
      name = values.BRAND_NAME_BN
      title = [values.BRAND_NAME_BN, values.BRAND_NAME_EN].join(' · ')
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      return { define: Object.fromEntries(names.map(name => [
        'import.meta.env.VITE_' + name, JSON.stringify(values[name] || ''),
      ])) }
    },
    transformIndexHtml(html) {
      return html.replace('__MARKET_TITLE__', () => title)
    },
  }, {
    name: 'offline-shell',
    enforce: 'post',
    generateBundle(_, bundle) {
      const icons = [192,512].map(n=>({src:'/icon-'+n+'.png',sizes:n+'x'+n,type:'image/png',purpose:'any maskable'}))
      const manifest = JSON.stringify({id:'/', name, short_name:name, lang:'bn',display:'standalone',
        theme_color:'#235b3d',background_color:'#faf9f2',start_url:'/?launch=1',scope:'/',icons})
      const assets=['/index.html','/manifest.webmanifest','/favicon.svg',...icons.map(i=>i.src),
        ...Object.keys(bundle).filter(k=>k.startsWith('assets/') && /\.(js|css|woff2)$/.test(k)).map(k=>'/'+k)]
      const code=readFileSync('src/sw.js','utf8')
      const version=createHash('sha256').update(code+assets.join()+manifest+readFileSync('index.html')).digest('hex').slice(0,16)
      this.emitFile({type:'asset',fileName:'manifest.webmanifest',source:manifest})
      this.emitFile({type:'asset',fileName:'sw.js',source:'self.release='+JSON.stringify(version)+';self.assets='+JSON.stringify(assets)+';\n'+code})
    },
  }],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
