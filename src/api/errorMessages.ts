import type { TFunction } from 'i18next'
import i18n from '../i18n'
import { ApiError } from './client'

export type ApiErrorCategory =
  | 'badRequest'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'tooManyRequests'
  | 'timeout'
  | 'serverError'
  | 'network'
  | 'unexpected'
  | 'unknown'

const BN_MESSAGES: Record<ApiErrorCategory, string> = {
  badRequest: 'তথ্য সঠিক নয়',
  unauthorized: 'লগইন করুন',
  forbidden: 'অনুমতি নেই',
  notFound: 'পাওয়া যায়নি',
  conflict: 'তথ্যের অবস্থা পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করে আবার চেষ্টা করুন।',
  tooManyRequests: 'অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
  timeout: 'অনুরোধের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
  serverError: 'সার্ভারে সমস্যা',
  network: 'ইন্টারনেট সংযোগ নেই',
  unexpected: 'অপ্রত্যাশিত তথ্য পাওয়া গেছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
  unknown: 'কোনো একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
}

const EN_MESSAGES: Record<ApiErrorCategory, string> = {
  badRequest: 'Invalid request or input data',
  unauthorized: 'Please sign in to continue',
  forbidden: 'You do not have permission for this action',
  notFound: 'Requested item was not found',
  conflict: 'This record has changed. Please refresh and try again.',
  tooManyRequests: 'Too many requests. Please wait a moment and try again.',
  timeout: 'Request timed out. Please try again.',
  serverError: 'Server error. Please try again later.',
  network: 'No internet connection',
  unexpected: 'Received an unexpected server response. Please try again.',
  unknown: 'Something went wrong. Please try again.',
}

const INTERNAL_ERROR_PATTERNS: readonly RegExp[] = [
  /traceback/i,
  /sqlalchemy/i,
  /psycopg/i,
  /sqlite3/i,
  /asyncpg/i,
  /file\s+"[^"]+"/i,
  /\bat\s+[\w.$]+\s*\(/i,
  /\bstack\b/i,
  /internal server error/i,
  /select\s+.+\s+from\s+/i,
  /insert\s+into\s+/i,
  /update\s+\w+\s+set\s+/i,
  /bearer\s+[a-z0-9._-]+/i,
  /password/i,
  /secret/i,
  /token/i,
]

const SENSITIVE_LOG_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/bearer\s+[a-z0-9._-]+/gi, 'Bearer [REDACTED]'],
  [/("?(?:access_token|refresh_token|password|new_password|secret|authorization)"?\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"'],
  [/((?:access_token|refresh_token|password|new_password|secret)=)[^\s&]+/gi, '$1[REDACTED]'],
  [/(\+?8801[3-9]\d{8}|01[3-9]\d{8})/g, '[PHONE_REDACTED]'],
  [/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]'],
]

export function isInternalOrSensitiveMessage(message: string): boolean {
  const trimmed = message.trim()
  if (!trimmed) return true
  if (trimmed.length > 240) return true
  return INTERNAL_ERROR_PATTERNS.some((pattern) => pattern.test(trimmed))
}

export function sanitizeDiagnosticMessage(value: unknown): string {
  const raw =
    value instanceof Error
      ? `${value.name}: ${value.message}`
      : typeof value === 'string'
        ? value
        : 'Unknown error'
  let sanitized = raw
  for (const [pattern, replacement] of SENSITIVE_LOG_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement)
  }
  return sanitized.slice(0, 500)
}

function extractStatus(error: unknown): number | null {
  if (error instanceof ApiError) {
    return error.status
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status: unknown }).status
    if (typeof status === 'number' && Number.isFinite(status)) {
      return status
    }
  }
  return null
}

function isTimeoutError(error: unknown, status: number | null): boolean {
  if (status === 408 || status === 504) {
    return true
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return true
    }
    if (/timed?\s*out|timeout/i.test(error.message)) {
      return true
    }
  }
  return false
}

function isNetworkFailure(error: unknown, status: number | null): boolean {
  if (error instanceof ApiError && error.isNetworkError) {
    return true
  }
  if (status === 0) {
    return true
  }
  if (error instanceof TypeError && /fetch|network|failed to fetch/i.test(error.message)) {
    return true
  }
  if (error instanceof Error && /network\s*error|failed to fetch|load failed/i.test(error.message)) {
    return true
  }
  return false
}

function isUnexpectedFormatError(error: unknown): boolean {
  if (error instanceof SyntaxError) {
    return true
  }
  if (error instanceof ApiError && /unexpected .* response/i.test(error.message)) {
    return true
  }
  return false
}

export function classifyApiError(error: unknown): ApiErrorCategory {
  const status = extractStatus(error)

  if (isTimeoutError(error, status)) {
    return 'timeout'
  }
  if (isNetworkFailure(error, status)) {
    return 'network'
  }
  if (isUnexpectedFormatError(error)) {
    return 'unexpected'
  }
  if (status === 400 || status === 422) {
    return 'badRequest'
  }
  if (status === 401) {
    return 'unauthorized'
  }
  if (status === 403) {
    return 'forbidden'
  }
  if (status === 404) {
    return 'notFound'
  }
  if (status === 409) {
    return 'conflict'
  }
  if (status === 429) {
    return 'tooManyRequests'
  }
  if (status !== null && status >= 500 && status < 600) {
    return 'serverError'
  }

  return 'unknown'
}

function extractSafeValidationDetail(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  if (error.status !== 400 && error.status !== 422) return null

  const detail = error.detail
  if (detail && typeof detail === 'object' && 'detail' in detail) {
    const inner = (detail as { detail?: unknown }).detail
    if (typeof inner === 'string' && !isInternalOrSensitiveMessage(inner)) {
      return inner.trim()
    }
  }
  if (!isInternalOrSensitiveMessage(error.message) && !/^Request failed \(\d+\)$/.test(error.message)) {
    return error.message.trim()
  }
  return null
}

export interface GetApiErrorMessageOptions {
  language?: string
  t?: TFunction
  fallback?: string
  allowSafeValidationDetail?: boolean
}

export function getApiErrorMessage(
  error: unknown,
  options: GetApiErrorMessageOptions = {},
): string {
  const category = classifyApiError(error)

  if (options.allowSafeValidationDetail && category === 'badRequest') {
    const safeDetail = extractSafeValidationDetail(error)
    if (safeDetail) {
      return safeDetail
    }
  }

  if (category === 'unknown' && options.fallback) {
    return options.fallback
  }

  const lang = options.language ?? i18n.language ?? 'bn'
  const fallbackByLang = lang.startsWith('en') ? EN_MESSAGES[category] : BN_MESSAGES[category]

  if (options.t) {
    return options.t(`errors.api.${category}`, { defaultValue: fallbackByLang })
  }

  try {
    if (i18n.isInitialized) {
      return i18n.t(`errors.api.${category}`, {
        lng: lang.startsWith('en') ? 'en' : 'bn',
        defaultValue: fallbackByLang,
      })
    }
  } catch {
    // Fall back to static dictionary if i18n fails
  }

  return fallbackByLang
}
