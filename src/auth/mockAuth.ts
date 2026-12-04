import type { User, UserRole } from '../api/types'

/**
 * Isolated development-only mock authentication adapter.
 * NEVER active in production builds (import.meta.env.DEV must be true)
 * and NEVER a substitute for backend authentication and authorization.
 */
const DEV_MOCK_SESSION_KEY = 'swachchhohat_dev_mock_role'
export const DEV_MOCK_OTP = '123456'

export const DEV_MOCK_USERS: Record<UserRole, User> = {
  farmer: {
    id: 'dev-mock-farmer',
    name: 'ডেমো কৃষক (Dev Mock)',
    phone: '+8801700000001',
    role: 'farmer',
    phone_verified: true,
    upazila: 'Faridpur Sadar',
    district: 'Faridpur',
  },
  buyer: {
    id: 'dev-mock-buyer',
    name: 'ডেমো ক্রেতা (Dev Mock)',
    phone: '+8801700000002',
    role: 'buyer',
    phone_verified: true,
  },
  moderator: {
    id: 'dev-mock-moderator',
    name: 'ডেমো মডারেটর (Dev Mock)',
    phone: '+8801700000003',
    role: 'moderator',
    phone_verified: true,
  },
  authority: {
    id: 'dev-mock-authority',
    name: 'ডেমো কর্তৃপক্ষ (Dev Mock)',
    phone: '+8801700000004',
    role: 'authority',
    phone_verified: true,
  },
  admin: {
    id: 'dev-mock-admin',
    name: 'ডেমো অ্যাডমিন (Dev Mock)',
    phone: '+8801700000005',
    role: 'admin',
    phone_verified: true,
  },
}

export function isDevMockAuthEnabled(): boolean {
  return Boolean(import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCK_AUTH === 'true')
}

export function getDevMockUserByPhone(normalizedPhone: string): User {
  const match = Object.values(DEV_MOCK_USERS).find((u) => u.phone === normalizedPhone)
  return match ?? DEV_MOCK_USERS.farmer
}

export function getStoredDevMockUser(): User | null {
  if (!isDevMockAuthEnabled()) return null
  try {
    const role = globalThis.sessionStorage?.getItem(DEV_MOCK_SESSION_KEY)
    if (role && role in DEV_MOCK_USERS) {
      return DEV_MOCK_USERS[role as UserRole]
    }
  } catch {
    // Ignore storage access failures
  }
  return null
}

export function setStoredDevMockRole(role: UserRole): User | null {
  if (!isDevMockAuthEnabled()) return null
  try {
    globalThis.sessionStorage?.setItem(DEV_MOCK_SESSION_KEY, role)
  } catch {
    // Ignore storage access failures
  }
  return DEV_MOCK_USERS[role]
}

export function clearStoredDevMockRole(): void {
  try {
    globalThis.sessionStorage?.removeItem(DEV_MOCK_SESSION_KEY)
  } catch {
    // Ignore storage access failures
  }
}
