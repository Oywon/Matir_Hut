const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯'

export function normalizeDigits(value: string): string {
  return value.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)))
}

/**
 * Validates and normalizes Bangladesh mobile numbers (013-019) to +8801XXXXXXXXX.
 * Accepts both English (0-9) and Bangla (০-৯) digits, with or without +880 / 880 prefix.
 */
export function normalizeBangladeshPhone(raw: string): string | null {
  const cleaned = normalizeDigits(raw).replace(/[\s()-]/g, '')
  if (/^01[3-9]\d{8}$/.test(cleaned)) {
    return `+88${cleaned}`
  }
  if (/^8801[3-9]\d{8}$/.test(cleaned)) {
    return `+${cleaned}`
  }
  if (/^\+8801[3-9]\d{8}$/.test(cleaned)) {
    return cleaned
  }
  return null
}

export function normalizeOtpCode(raw: string): string {
  return normalizeDigits(raw).replace(/\s+/g, '')
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(normalizeOtpCode(raw))
}
