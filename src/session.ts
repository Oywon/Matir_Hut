import { ApiFailure, clearPending, enqueue, queueable } from './offline'
import { apiBase } from './config/brand'
import { apiError } from './i18n'
import type { components } from './api.generated'

// Drop credentials retained by the earlier browser client during upgrades.
if (typeof window !== 'undefined') sessionStorage.removeItem('access_token')

let token = ''
let owner = ''
let generation = 0
let requests = new AbortController()
let refresh: Promise<void> | undefined
const retryKeys = new Map<string, string>()
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('account-change')

export const accountId=()=>owner
export function changeAccount(access = '', id = '') {
  if(owner && id!==owner) void clearPending(owner).catch(()=>{})
  requests.abort()
  requests = new AbortController()
  generation++
  token = access
  owner = id
  if (id) sessionStorage.setItem('dashboard-link','yes')
  else sessionStorage.removeItem('dashboard-link')
  retryKeys.clear()
  window.dispatchEvent(new Event('account-ready'))
  channel?.postMessage('changed')
}

channel?.addEventListener('message', () => {
  if (owner) window.location.replace('/login')
})

export function signedIn() {
  return !!owner || sessionStorage.getItem('dashboard-link') === 'yes'
}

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
    owner = result.user?.id || ''
    window.dispatchEvent(new Event('account-ready'))
  }
  refresh ??= (navigator.locks ? navigator.locks.request('rotate-session', rotate) : rotate())
    .finally(() => { refresh = undefined })
  await refresh
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const active = generation
  const retryable = init.method === 'POST' && (path === '/sales' || path.endsWith('/comments') || path.startsWith('/lots/'))
  const fingerprint = retryable ? path + JSON.stringify(init.body) : ''
  const preset = new Headers(init.headers).get('Idempotency-Key')
  const key = preset || (retryable ? retryKeys.get(fingerprint) ?? crypto.randomUUID() : undefined)
  if (key && retryable && !preset) retryKeys.set(fingerprint, key)
  if(!navigator.onLine && queueable(path, init.method||'') && !preset) {
    await enqueue(owner,path,init,key||crypto.randomUUID())
    retryKeys.delete(fingerprint)
    return {queued:true} as T
  }
  // A query observer may briefly remount between cache clearing and navigation.
  // Do not request private data or rotate a session after sign-out.
  const accountRead = path === '/users/me' || path === '/me' || path.startsWith('/me/') || path === '/auth/sessions'
  if(accountRead && !token){
    if(generation && !signedIn()) throw new Error(apiError(null))
    await renew()
  }
  const publicRead=(!init.method || init.method==='GET') && (path.startsWith('/prices/fair-range?') || path.startsWith('/public/market-summary?'))
  const firstVisit=publicRead && import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.serviceWorker.controller
  const original = publicRead ? '' : token
  function send() {
    if (active !== generation) throw new Error(apiError(null))
    return fetch(apiBase + path, {
      ...init, signal:original ? requests.signal : init.signal, credentials: publicRead ? 'omit' : 'include', cache: 'no-store',
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        'X-Requested-With': 'matirhat',
        ...(token && !publicRead ? { Authorization: 'Bearer ' + token } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
        ...init.headers,
      },
    }).catch(() => { throw new Error(apiError(null)) })
  }
  let response = await send()
  if(original && active!==generation)throw new Error(apiError(null))
  if (response.status === 401 && original && !['/auth/login', '/auth/register', '/auth/showcase'].includes(path)) {
    if (original === token) await renew()
    response = await send()
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const requestId = response.headers.get('X-Request-ID')
    throw new ApiFailure(apiError(body) + (requestId ? ' · ' + requestId : ''),response.status)
  }
  if (response.status === 204) return undefined as T
  const result = response.headers.get('content-type')?.startsWith('image/')
    ? await response.blob() : await response.json()
  if (key && !preset) retryKeys.delete(fingerprint)
  // The first navigation can fetch prices before the worker takes control.
  if(firstVisit && response.ok && !response.redirected && new URL(response.url).origin===location.origin){
    void navigator.serviceWorker.ready.then(reg=>reg.active?.postMessage({warm:response.url})).catch(()=>{})
  }
  if(publicRead && response.headers.has('X-Saved-At')) result.cachedAt=response.headers.get('X-Saved-At')
  return result as T
}
