import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AUTH_EXPIRED_EVENT, ApiError, clearAuthTokens, getAccessToken } from '../api/client'
import { apiClient } from '../api/useApi'
import { getShowcaseRole, saveShowcaseSession } from '../demo/showcase'
import type { LoginPayload, RegisterPayload, User, UserRole } from '../api/types'
import { AuthContext } from './authContextValue'
import type { OtpSignInResult } from './authContextValue'
import {
  DEV_MOCK_OTP,
  clearStoredDevMockRole,
  getDevMockUserByPhone,
  getStoredDevMockUser,
  isDevMockAuthEnabled,
  setStoredDevMockRole,
} from './mockAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const devMockAvailable = isDevMockAuthEnabled()
  const [user, setUser] = useState<User | null>(() => getStoredDevMockUser())
  const [showcase, setShowcase] = useState(() => getAccessToken() ? null : getShowcaseRole())
  const [isDevMockSession, setIsDevMockSession] = useState<boolean>(() => Boolean(getStoredDevMockUser()))
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (getStoredDevMockUser()) return false
    return Boolean(getAccessToken())
  })

  const startShowcase = useCallback((role: 'farmer' | 'buyer') => {
    if (user || getAccessToken()) return
    saveShowcaseSession(role)
    setShowcase(role)
  }, [user])

  useEffect(() => {
    if (user) saveShowcaseSession(null)
  }, [user])

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const mockUser = getStoredDevMockUser()
    if (mockUser) {
      setUser(mockUser)
      setIsDevMockSession(true)
      setIsLoading(false)
      return mockUser
    }

    if (!getAccessToken()) {
      setUser(null)
      setIsDevMockSession(false)
      setIsLoading(false)
      return null
    }

    setIsLoading(true)
    try {
      const profile = await apiClient.getMe()
      setUser(profile)
      setIsDevMockSession(false)
      return profile
    } catch {
      clearAuthTokens()
      setUser(null)
      setIsDevMockSession(false)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const handleExpired = () => {
      saveShowcaseSession(null)
      setShowcase(null)
      clearStoredDevMockRole()
      setUser(null)
      setIsDevMockSession(false)
      setIsLoading(false)
      queryClient.clear()
    }
    globalThis.addEventListener?.(AUTH_EXPIRED_EVENT, handleExpired)
    return () => {
      globalThis.removeEventListener?.(AUTH_EXPIRED_EVENT, handleExpired)
    }
  }, [queryClient])

  useEffect(() => {
    const mockUser = getStoredDevMockUser()
    if (mockUser || !getAccessToken()) {
      return
    }
    let cancelled = false
    apiClient
      .getMe()
      .then((profile) => {
        if (!cancelled) {
          setUser(profile)
          setIsDevMockSession(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearAuthTokens()
          setUser(null)
          setIsDevMockSession(false)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (payload: LoginPayload) => {
    clearStoredDevMockRole()
    const result = await apiClient.login(payload)
    setUser(result.user)
    setIsDevMockSession(false)
    return result
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    clearStoredDevMockRole()
    const result = await apiClient.register(payload)
    if ('user' in result) {
      setUser(result.user)
      setIsDevMockSession(false)
    }
    return result
  }, [])

  const requestOtp = useCallback(
    async (phone: string, purpose: 'phone_verification' | 'password_reset' = 'phone_verification') => {
      if (isDevMockAuthEnabled()) {
        return { message: 'Development mock OTP is ready.' }
      }
      return apiClient.requestOtp(phone, purpose)
    },
    [],
  )

  const verifyOtpAndSignIn = useCallback(async (phone: string, code: string): Promise<OtpSignInResult> => {
    if (isDevMockAuthEnabled()) {
      if (code !== DEV_MOCK_OTP) {
        throw new ApiError('Verification code is invalid or expired', { status: 400 })
      }
      clearAuthTokens()
      const matched = getDevMockUserByPhone(phone)
      const stored = setStoredDevMockRole(matched.role as UserRole)
      setUser(stored)
      setIsDevMockSession(true)
      return { verified: true, authenticated: true, user: stored }
    }

    clearStoredDevMockRole()
    const verification = await apiClient.verifyOtp({ phone, code })
    if (!verification.access_token) {
      return { verified: verification.phone_verified, authenticated: false, user: null }
    }

    try {
      const profile = await apiClient.getMe()
      setUser(profile)
      setIsDevMockSession(false)
      return { verified: verification.phone_verified, authenticated: true, user: profile }
    } catch (error) {
      clearAuthTokens()
      setUser(null)
      setIsDevMockSession(false)
      throw error
    }
  }, [])

  const logout = useCallback(async () => {
    saveShowcaseSession(null)
    setShowcase(null)
    try {
      if (!isDevMockSession && getAccessToken()) {
        await apiClient.logout()
      } else {
        clearAuthTokens()
      }
    } catch {
      clearAuthTokens()
    } finally {
      clearStoredDevMockRole()
      setUser(null)
      setIsDevMockSession(false)
      queryClient.clear()
    }
  }, [isDevMockSession, queryClient])

  const loginWithDevMock = useCallback((role: UserRole) => {
    if (!isDevMockAuthEnabled()) return null
    clearAuthTokens()
    const mockUser = setStoredDevMockRole(role)
    if (mockUser) {
      setUser(mockUser)
      setIsDevMockSession(true)
    }
    return mockUser
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isShowcase: !!showcase && !user,
      showcaseRole: user ? null : showcase,
      startShowcase,
      isLoading,
      isDevMockSession,
      devMockAvailable,
      login,
      register,
      requestOtp,
      verifyOtpAndSignIn,
      logout,
      loginWithDevMock,
      refreshUser,
    }),
    [
      user,
      showcase,
      startShowcase,
      isLoading,
      isDevMockSession,
      devMockAvailable,
      login,
      register,
      requestOtp,
      verifyOtpAndSignIn,
      logout,
      loginWithDevMock,
      refreshUser,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
