// These public sample values only open the presentation. They never issue an API token.
export const SHOWCASE_PHONE = '01700000001'
export const SHOWCASE_PASSWORD = '12345'
const SESSION_KEY = 'matir-hut:farmer-preview'

export function hasShowcaseSession() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === 'active'
  } catch {
    return false
  }
}

export function saveShowcaseSession(active: boolean) {
  try {
    if (active) sessionStorage.setItem(SESSION_KEY, 'active')
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // The in-memory preview still works when tab storage is blocked.
  }
}
