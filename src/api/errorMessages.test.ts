import { describe, expect, it } from 'vitest'
import { ApiError } from './client'
import { getApiErrorMessage, sanitizeDiagnosticMessage } from './errorMessages'

describe('Centralized API errorMessages', () => {
  it('maps required HTTP status codes and network errors to exact Bangla messages', () => {
    expect(getApiErrorMessage(new ApiError('Bad request', { status: 400 }), { language: 'bn' })).toBe(
      'তথ্য সঠিক নয়',
    )
    expect(getApiErrorMessage(new ApiError('Unauthorized', { status: 401 }), { language: 'bn' })).toBe(
      'লগইন করুন',
    )
    expect(getApiErrorMessage(new ApiError('Forbidden', { status: 403 }), { language: 'bn' })).toBe(
      'অনুমতি নেই',
    )
    expect(getApiErrorMessage(new ApiError('Not found', { status: 404 }), { language: 'bn' })).toBe(
      'পাওয়া যায়নি',
    )
    expect(getApiErrorMessage(new ApiError('Internal error', { status: 500 }), { language: 'bn' })).toBe(
      'সার্ভারে সমস্যা',
    )
    expect(getApiErrorMessage(new ApiError('Bad gateway', { status: 502 }), { language: 'bn' })).toBe(
      'সার্ভারে সমস্যা',
    )
    expect(
      getApiErrorMessage(new ApiError('Failed to fetch', { status: 0, isNetworkError: true }), {
        language: 'bn',
      }),
    ).toBe('ইন্টারনেট সংযোগ নেই')
  })

  it('handles 429, 409, timeouts, unexpected formats, and unknown error fallbacks', () => {
    expect(
      getApiErrorMessage(new ApiError('Too many', { status: 429 }), { language: 'bn' }),
    ).toContain('অনেকবার চেষ্টা')
    expect(
      getApiErrorMessage(new ApiError('Conflict', { status: 409 }), { language: 'bn' }),
    ).toContain('অবস্থা পরিবর্তিত')

    const timeoutErr = new Error('The operation timed out')
    timeoutErr.name = 'TimeoutError'
    expect(getApiErrorMessage(timeoutErr, { language: 'bn' })).toContain('সময়সীমা শেষ')
    expect(getApiErrorMessage(new ApiError('Gateway timeout', { status: 504 }), { language: 'bn' })).toContain(
      'সময়সীমা শেষ',
    )

    expect(getApiErrorMessage(new SyntaxError('Unexpected token < in JSON'), { language: 'bn' })).toContain(
      'অপ্রত্যাশিত তথ্য',
    )
    expect(getApiErrorMessage({ weird: true }, { language: 'bn' })).toContain('সমস্যা হয়েছে')
  })

  it('supports English translations and never exposes raw backend stack traces or SQL internals', () => {
    const rawTrace = new ApiError(
      'Traceback (most recent call last): sqlalchemy.exc.OperationalError SELECT * FROM users',
      { status: 500 },
    )
    const bnMessage = getApiErrorMessage(rawTrace, { language: 'bn' })
    const enMessage = getApiErrorMessage(rawTrace, { language: 'en' })

    expect(bnMessage).toBe('সার্ভারে সমস্যা')
    expect(bnMessage).not.toMatch(/Traceback|sqlalchemy|SELECT/i)
    expect(enMessage).toBe('Server error. Please try again later.')
    expect(enMessage).not.toMatch(/Traceback|sqlalchemy|SELECT/i)

    expect(getApiErrorMessage(new ApiError('Unauthorized', { status: 401 }), { language: 'en' })).toBe(
      'Please sign in to continue',
    )
    expect(
      getApiErrorMessage(new ApiError('Network', { status: 0, isNetworkError: true }), {
        language: 'en',
      }),
    ).toBe('No internet connection')
  })

  it('preserves safe validation detail only when explicitly enabled and blocks sensitive strings', () => {
    const safe422 = new ApiError('Quantity must be greater than zero', {
      status: 422,
      detail: { detail: 'Quantity must be greater than zero' },
    })
    expect(
      getApiErrorMessage(safe422, { language: 'en', allowSafeValidationDetail: true }),
    ).toBe('Quantity must be greater than zero')

    const unsafe400 = new ApiError('Bearer secret-jwt-token failed at SQLite', {
      status: 400,
      detail: { detail: 'Bearer secret-jwt-token failed at sqlite3' },
    })
    expect(
      getApiErrorMessage(unsafe400, { language: 'bn', allowSafeValidationDetail: true }),
    ).toBe('তথ্য সঠিক নয়')
  })

  it('redacts tokens, passwords, emails, and Bangladesh phone numbers in diagnostic logs', () => {
    const dirty =
      'Auth failed with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def phone +8801700000001 email user@example.com "password":"secret123"'
    const clean = sanitizeDiagnosticMessage(dirty)
    expect(clean).not.toContain('eyJhbGciOiJIUzI1NiJ9')
    expect(clean).not.toContain('01700000001')
    expect(clean).not.toContain('user@example.com')
    expect(clean).not.toContain('secret123')
    expect(clean).toContain('[REDACTED]')
    expect(clean).toContain('[PHONE_REDACTED]')
    expect(clean).toContain('[EMAIL_REDACTED]')
  })
})
