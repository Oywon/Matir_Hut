import type { components } from '../api.generated'
import { brandDefaults } from './defaults'

export const apiBase = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export const brand: components['schemas']['PublicBrand'] = {
  name_bn: import.meta.env.VITE_BRAND_NAME_BN || brandDefaults.BRAND_NAME_BN,
  name_en: import.meta.env.VITE_BRAND_NAME_EN || brandDefaults.BRAND_NAME_EN,
  tagline_bn: import.meta.env.VITE_BRAND_TAGLINE_BN || brandDefaults.BRAND_TAGLINE_BN,
  tagline_en: import.meta.env.VITE_BRAND_TAGLINE_EN || brandDefaults.BRAND_TAGLINE_EN,
  support_email: import.meta.env.VITE_SUPPORT_EMAIL || brandDefaults.SUPPORT_EMAIL,
}

export let communityEnabled = false

export async function loadBrand() {
  const result = await fetch(apiBase + '/config', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
  if (!result.ok) throw new Error()
  const config: components['schemas']['PublicConfig'] = await result.json()
  for (const key of Object.keys(brand) as (keyof typeof brand)[]) {
    const value = config.brand?.[key]
    if (typeof value === 'string' && value.trim()) brand[key] = value
  }
  communityEnabled = config.flags?.COMMUNITY_ENABLED === true
  return config.demo_mode === true
}
