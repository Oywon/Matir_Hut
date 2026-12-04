import { API_BASE_URL, ENDPOINTS } from './endpoints'
import type { AuthResponse } from './types'

const ACCESS_TOKEN_KEY = 'access_token'
const REFRESH_TOKEN_KEY = 'refresh_token'

export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown
  readonly retryAfter: string | null
  readonly isNetworkError: boolean
  readonly isUnavailableEndpoint: boolean

  constructor(
    message: string,
    options: {
      status: number
      detail?: unknown
      retryAfter?: string | null
      isNetworkError?: boolean
      isUnavailableEndpoint?: boolean
    },
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = options.status
    this.detail = options.detail
    this.retryAfter = options.retryAfter ?? null
    this.isNetworkError = options.isNetworkError ?? false
    this.isUnavailableEndpoint = options.isUnavailableEndpoint ?? false
  }
}

export function getAccessToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(ACCESS_TOKEN_KEY) ?? null
  } catch {
    return null
  }
}

export function getRefreshToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(REFRESH_TOKEN_KEY) ?? null
  } catch {
    return null
  }
}

export function storeAuthTokens(tokens: { access_token: string; refresh_token?: string | null }): void {
  try {
    globalThis.sessionStorage?.setItem(ACCESS_TOKEN_KEY, tokens.access_token)
    if (tokens.refresh_token) {
      globalThis.sessionStorage?.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token)
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function clearAuthTokens(): void {
  try {
    globalThis.sessionStorage?.removeItem(ACCESS_TOKEN_KEY)
    globalThis.sessionStorage?.removeItem(REFRESH_TOKEN_KEY)
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export const AUTH_EXPIRED_EVENT = 'swachchhohat:auth-expired'

function notifyAuthExpired(): void {
  clearAuthTokens()
  if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    globalThis.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
  }
}

function extractErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail?: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => (item && typeof item === 'object' && 'msg' in item ? String((item as { msg: unknown }).msg) : ''))
        .filter(Boolean)
      if (messages.length > 0) return messages.join('; ')
    }
  }
  return `Request failed (${status})`
}

let inFlightRefresh: Promise<string | null> | null = null

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) return null

  if (inFlightRefresh) {
    return inFlightRefresh
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}${ENDPOINTS.auth.refresh}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!response.ok) {
        clearAuthTokens()
        return null
      }
      const data = (await response.json()) as AuthResponse
      storeAuthTokens(data)
      return data.access_token
    } catch {
      return null
    } finally {
      inFlightRefresh = null
    }
  })()

  return inFlightRefresh
}

export interface ApiRequestOptions extends RequestInit {
  skipAuth?: boolean
  skipRefreshRetry?: boolean
}

export async function apiRequest<T>(path: string, init: ApiRequestOptions = {}): Promise<T> {
  const { skipAuth = false, skipRefreshRetry = false, headers: customHeaders, body, ...rest } = init
  const token = skipAuth ? null : getAccessToken()
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }

  if (customHeaders) {
    const normalized = new Headers(customHeaders)
    normalized.forEach((value, key) => {
      headers[key] = value
    })
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      body,
      headers,
    })
  } catch (error) {
    throw new ApiError(
      error instanceof Error ? error.message : 'Network error',
      { status: 0, isNetworkError: true },
    )
  }

  if (
    response.status === 401 &&
    !skipAuth &&
    !skipRefreshRetry &&
    path !== ENDPOINTS.auth.login &&
    path !== ENDPOINTS.auth.refresh
  ) {
    const newAccessToken = await tryRefreshAccessToken()
    if (newAccessToken) {
      return apiRequest<T>(path, { ...init, skipRefreshRetry: true })
    }
    notifyAuthExpired()
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null)
    throw new ApiError(extractErrorMessage(errorBody, response.status), {
      status: response.status,
      detail: errorBody,
      retryAfter: response.headers.get('Retry-After'),
    })
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
