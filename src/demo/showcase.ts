// These public sample values only open the presentation. They never issue an API token.
export const SHOWCASE_PHONE = '01700000001'
export const BUYER_PHONE = '01700000002'
export const SHOWCASE_PASSWORD = '12345'
const SESSION_KEY = 'matir-hut:farmer-preview'

export function getShowcaseRole(): 'buyer' | 'farmer' | null {
  try {
    const role = sessionStorage.getItem(SESSION_KEY)
    return role === 'buyer' ? 'buyer' : role === 'active' || role === 'farmer' ? 'farmer' : null
  } catch {
    return null
  }
}

export function saveShowcaseSession(active: 'buyer' | 'farmer' | null) {
  try {
    if (active) sessionStorage.setItem(SESSION_KEY, active)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // The in-memory preview still works when tab storage is blocked.
  }
}
