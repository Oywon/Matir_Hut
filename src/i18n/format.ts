const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const
const BANGLA_TO_ENGLISH: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
}

/**
 * Converts ASCII digits (0-9) to Bangla digits (০-৯) while preserving signs, separators, and exact decimal precision.
 */
export function toBn(value: string | number): string {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return ''
  }
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit)
}

/**
 * Replaces Bangla digits (০-৯) with ASCII digits (0-9) without validating numeric syntax.
 */
export function normalizeBnDigits(value: string): string {
  return value.replace(/[০-৯]/g, (digit) => BANGLA_TO_ENGLISH[digit] ?? digit)
}

/**
 * Parses a Bangla or English numeric string (or finite number) into a canonical ASCII numeric string.
 * Preserves negative signs and exact decimal places; returns null for invalid input (never coerces to 0).
 */
export function fromBn(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : null
  }
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = normalizeBnDigits(value).trim()
  if (!trimmed) {
    return null
  }

  const unsigned = trimmed.startsWith('+') ? trimmed.slice(1) : trimmed
  const hasCommas = unsigned.includes(',')
  const validPattern = hasCommas
    ? /^-?(?:\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/
    : /^-?\d+(?:\.\d+)?$/

  if (!validPattern.test(unsigned)) {
    return null
  }

  const canonical = hasCommas ? unsigned.replace(/,/g, '') : unsigned
  const numeric = Number(canonical)
  if (!Number.isFinite(numeric)) {
    return null
  }

  return canonical
}

export function formatNumericDisplay(value: string | number, language: string): string {
  const raw = String(value)
  return language.startsWith('bn') ? toBn(raw) : raw
}

/**
 * Formats an amount in BDT (`৳`) for Bangla or English without floating-point mutation.
 * Preserves exact decimal precision from string inputs and returns null (or fallback) when invalid.
 */
export function formatCurrency(
  amount: string | number | null | undefined,
  language: string,
  options: { currencySymbol?: string; fallback?: string | null } = {},
): string | null {
  const symbol = options.currencySymbol ?? '৳'
  const canonical = fromBn(amount)
  if (canonical === null) {
    return options.fallback ?? null
  }

  const isNegative = canonical.startsWith('-')
  const abs = isNegative ? canonical.slice(1) : canonical
  const formattedDigits = language.startsWith('bn') ? toBn(abs) : abs
  return `${isNegative ? '-' : ''}${symbol} ${formattedDigits}`
}

function parseStrictIsoDateOnly(
  raw: string,
): { year: number; month: number; day: number } | null {
  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const midnightUtcMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.0+)?(?:Z|\+00:00|-00:00)$/i,
  )
  const match = dateOnlyMatch ?? midnightUtcMatch
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

export function formatTimestamp(
  iso: string | null | undefined,
  language: string,
  options: { timeZone?: string } = {},
): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  try {
    return new Intl.DateTimeFormat(language.startsWith('bn') ? 'bn-BD' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      ...(options.timeZone ? { timeZone: options.timeZone } : {}),
    }).format(parsed)
  } catch {
    return iso
  }
}

export function formatDate(
  iso: string | null | undefined,
  language: string,
  options: { timeZone?: string } = {},
): string | null {
  if (!iso) return null
  const trimmed = iso.trim()
  if (!trimmed) return null

  const locale = language.startsWith('bn') ? 'bn-BD' : 'en-US'
  const dateOnly = parseStrictIsoDateOnly(trimmed)
  if (dateOnly) {
    const utcDate = new Date(Date.UTC(dateOnly.year, dateOnly.month - 1, dateOnly.day))
    try {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(utcDate)
    } catch {
      return `${dateOnly.year}-${String(dateOnly.month).padStart(2, '0')}-${String(dateOnly.day).padStart(2, '0')}`
    }
  }

  // Reject impossible YYYY-MM-DD dates embedded in ISO strings
  const leadingDate = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/)
  if (leadingDate) {
    const y = Number(leadingDate[1])
    const m = Number(leadingDate[2])
    const d = Number(leadingDate[3])
    const check = new Date(Date.UTC(y, m - 1, d))
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
      return null
    }
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      ...(options.timeZone ? { timeZone: options.timeZone } : {}),
    }).format(parsed)
  } catch {
    return trimmed.slice(0, 10)
  }
}

export function getTodayLocalDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
