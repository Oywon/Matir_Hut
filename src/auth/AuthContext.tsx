import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { clearAuthTokens, getAccessToken } from '../api/client'
import { apiClient } from '../api/useApi'
import type { LoginPayload, RegisterPayload, User, UserRole } from '../api/types'
import { AuthContext } from './authContextValue'
import {
  clearStoredDevMockRole,
  getStoredDevMockUser,
  isDevMockAuthEnabled,
  setStoredDevMockRole,
} from './mockAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const devMockAvailable = isDevMockAuthEnabled()
  const [user, setUser] = useState<User | null>(() => getStoredDevMockUser())
  const [isDevMockSession, setIsDevMockSession] = useState<boolean>(() => Boolean(getStoredDevMockUser()))
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (getStoredDevMockUser()) return false
    return Boolean(getAccessToken())
  })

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

  const logout = useCallback(async () => {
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
      isLoading,
      isDevMockSession,
      devMockAvailable,
      login,
      register,
      logout,
      loginWithDevMock,
      refreshUser,
    }),
    [
      user,
      isLoading,
      isDevMockSession,
      devMockAvailable,
      login,
      register,
      logout,
      loginWithDevMock,
      refreshUser,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
