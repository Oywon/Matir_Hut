import { brand } from '../config/brand'
import type { components } from '../api.generated'
import bn from './bn.json'
import en from './en.json'

export type Language = 'bn' | 'en'
export type Message = keyof typeof bn
const catalogs = { bn, en }
let current: Language = typeof window !== 'undefined' && localStorage.getItem('language') === 'en' ? 'en' : 'bn'

export function language() { return current }

export function setLanguage(value: Language) {
  current = value
  document.documentElement.lang = current
  localStorage.setItem('language', current)
}

export function t(key: Message) {
  return catalogs[current][key]
    .replaceAll('{brand}', current === 'bn' ? brand.name_bn : brand.name_en)
    .replaceAll('{bn}', brand.name_bn)
    .replaceAll('{en}', brand.name_en)
    .replaceAll('{tagline}', current === 'bn' ? brand.tagline_bn : brand.tagline_en)
}

export function apiError(body: Partial<components['schemas']['ProblemDetails']> | null) {
  const key = body?.message_key
  return t(key?.startsWith('errors.') && Object.hasOwn(bn, key) ? key as Message : 'errors.request_failed')
}
