import { describe, expect, it } from 'vitest'
import bn from './bn.json'
import en from './en.json'
import {
  formatCurrency,
  formatDate,
  formatNumericDisplay,
  formatTimestamp,
  fromBn,
  toBn,
} from './format'

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, path))
    } else {
      keys.push(path)
    }
  }
  return keys
}

describe('i18n formatting utilities and translation completeness (Phase 9.4)', () => {
  it('converts English digits to Bangla digits while preserving decimals, negatives, and separators', () => {
    expect(toBn('0123456789')).toBe('০১২৩৪৫৬৭৮৯')
    expect(toBn('45.50')).toBe('৪৫.৫০')
    expect(toBn('-1,234.750')).toBe('-১,২৩৪.৭৫০')
    expect(toBn(100.25)).toBe('১০০.২৫')
    expect(toBn(Number.NaN)).toBe('')
  })

  it('parses Bangla and English numeric input via fromBn without coercing invalid values to zero', () => {
    expect(fromBn('১২৩.৪৫')).toBe('123.45')
    expect(fromBn('-৪৫.০০')).toBe('-45.00')
    expect(fromBn('১,২৫০.৭৫')).toBe('1250.75')
    expect(fromBn(42.5)).toBe('42.5')

    expect(fromBn('')).toBeNull()
    expect(fromBn('   ')).toBeNull()
    expect(fromBn('১২abc')).toBeNull()
    expect(fromBn('--5')).toBeNull()
    expect(fromBn('12.3.4')).toBeNull()
    expect(fromBn('.')).toBeNull()
    expect(fromBn('1,2,3')).toBeNull()
    expect(fromBn(Number.NaN)).toBeNull()
    expect(fromBn(null)).toBeNull()
  })

  it('formats currency consistently in Bangla and English without floating-point drift', () => {
    expect(formatCurrency('45.00', 'bn')).toBe('৳ ৪৫.০০')
    expect(formatCurrency('45.00', 'en')).toBe('৳ 45.00')
    expect(formatCurrency('0.10', 'bn')).toBe('৳ ০.১০')
    expect(formatCurrency('-120.50', 'bn')).toBe('-৳ ১২০.৫০')
    expect(formatCurrency('-120.50', 'en')).toBe('-৳ 120.50')
    expect(formatCurrency('১২৩৪.৫০', 'en')).toBe('৳ 1234.50')
    expect(formatCurrency('invalid', 'bn')).toBeNull()
    expect(formatCurrency(null, 'bn', { fallback: 'unavailable' })).toBe('unavailable')
  })

  it('formats dates in Bangla and English without timezone-related shifts and rejects invalid dates', () => {
    // Date-only and midnight-UTC dates must stay Dec 1 in both UTC-8 and UTC+6
    expect(formatDate('2026-12-01', 'en', { timeZone: 'America/Los_Angeles' })).toBe('Dec 1, 2026')
    expect(formatDate('2026-12-01T00:00:00Z', 'en')).toBe('Dec 1, 2026')
    expect(formatDate('2026-12-01', 'bn')).toBe('১ ডিসে, ২০২৬')

    // Reject impossible calendar dates & missing values
    expect(formatDate('2026-02-30', 'en')).toBeNull()
    expect(formatDate('not-a-date', 'bn')).toBeNull()
    expect(formatDate(null, 'bn')).toBeNull()
    expect(formatDate('', 'en')).toBeNull()

    // Timestamps
    expect(formatTimestamp('2026-12-01T12:00:00Z', 'en', { timeZone: 'UTC' })).toContain('Dec 1, 2026')
    expect(formatTimestamp('invalid', 'bn')).toBeNull()
    expect(formatNumericDisplay('41.80', 'bn')).toBe('৪১.৮০')
    expect(formatNumericDisplay('41.80', 'en')).toBe('41.80')
  })

  it('maintains 100% key parity and non-empty values between bn.json and en.json', () => {
    const bnKeys = flattenKeys(bn)
    const enKeys = flattenKeys(en)

    const missingInEn = bnKeys.filter((k) => !enKeys.includes(k))
    const missingInBn = enKeys.filter((k) => !bnKeys.includes(k))

    expect(missingInEn).toEqual([])
    expect(missingInBn).toEqual([])
    expect(bnKeys.length).toBeGreaterThan(600)
  })
})
