import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import bn from '../../src/i18n/bn.json'
import en from '../../src/i18n/en.json'
import { apiError } from '../../src/i18n'

const source = readdirSync('src', { recursive: true })
  .filter(name => /\.(tsx?|json|css)$/.test(String(name)))
  .map(name => readFileSync('src/' + name, 'utf8'))
  .join('\n')
const views = ['src/App.tsx', 'src/Account.tsx', 'src/Workspaces.tsx', 'src/pages/public/PublicDashboardPage.tsx',
  'src/pages/docs/DocsPage.tsx', 'src/pages/docs/docsLoader.ts'].map(name => readFileSync(name, 'utf8')).join('\n')

describe('public copy', () => {
  it('uses the configured brand throughout', () => {
    expect(source + readFileSync('index.html','utf8')).not.toMatch(/swachchhohat|স্বচ্ছহাট/i)
  })
  it('requires matching keys, placeholders and consumers', () => {
    expect(Object.keys(bn).sort()).toEqual(Object.keys(en).sort())
    for (const key of Object.keys(bn) as (keyof typeof bn)[]) {
      expect(bn[key].trim()).toBeTruthy()
      expect(en[key].trim()).toBeTruthy()
      expect(bn[key].match(/\{\w+\}/g)).toEqual(en[key].match(/\{\w+\}/g))
      if (!key.startsWith('errors.')) expect(views.includes("t('" + key + "')"), key).toBe(true)
    }
  })
  it('never renders an arbitrary error detail or key', () => {
    expect(apiError({ message_key:'errors.validation' })).toBe(bn['errors.validation'])
    expect(apiError({ message_key:'<script>' })).toBe(bn['errors.request_failed'])
  })
})
