import { apiBase } from './config/brand'
import { apiError } from './i18n'
import type { components } from './api.generated'

// Drop credentials retained by the earlier browser client during upgrades.
if (typeof window !== 'undefined') sessionStorage.removeItem('access_token')

let token = ''
let owner = ''
let generation = 0
let refresh: Promise<void> | undefined
const retryKeys = new Map<string, string>()
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('account-change')

export function changeAccount(access = '', id = '') {
  generation++
  token = access
  owner = id
  if (id) sessionStorage.setItem('dashboard-link','yes')
  else sessionStorage.removeItem('dashboard-link')
  retryKeys.clear()
  channel?.postMessage('changed')
}

channel?.addEventListener('message', () => {
  if (owner) window.location.replace('/login')
})

async function renew() {
  const active = generation
  async function rotate() {
    if (active !== generation) return
    const r = await fetch(apiBase + '/auth/refresh', {
      method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'matirhat' },
    }).catch(() => { throw new Error(apiError(null)) })
    if (!r.ok) {
      if (r.status === 401) sessionStorage.removeItem('dashboard-link')
      if (r.status === 401 && owner) window.location.replace('/login')
      throw new Error(apiError(await r.json().catch(() => null)))
    }
    const result: components['schemas']['AuthResponse'] = await r.json()
    if (active !== generation || (owner && result.user?.id !== owner)) throw new Error(apiError(null))
    token = result.access_token
    owner = result.user?.id
  }
  refresh ??= (navigator.locks ? navigator.locks.request('rotate-session', rotate) : rotate())
    .finally(() => { refresh = undefined })
  await refresh
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const active = generation
  const retryable = init.method === 'POST' && (path === '/sales' || path.startsWith('/lots/'))
  const fingerprint = retryable ? path + JSON.stringify(init.body) : ''
  const key = retryable ? retryKeys.get(fingerprint) ?? crypto.randomUUID() : undefined
  if (key) retryKeys.set(fingerprint, key)
  if (path === '/users/me' && !token) await renew()
  const original = token
  function send() {
    if (active !== generation) throw new Error(apiError(null))
    return fetch(apiBase + path, {
      ...init, credentials: 'include', cache: 'no-store',
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        'X-Requested-With': 'matirhat',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
        ...init.headers,
      },
    }).catch(() => { throw new Error(apiError(null)) })
  }
  let response = await send()
  if (response.status === 401 && original && !['/auth/login', '/auth/register'].includes(path)) {
    if (original === token) await renew()
    response = await send()
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const requestId = response.headers.get('X-Request-ID')
    throw new Error(apiError(body) + (requestId ? ' · ' + requestId : ''))
  }
  if (response.status === 204) return undefined as T
  const result = response.headers.get('content-type')?.startsWith('image/')
    ? await response.blob() : await response.json()
  if (key) retryKeys.delete(fingerprint)
  return result as T
}
