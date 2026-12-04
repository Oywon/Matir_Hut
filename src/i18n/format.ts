const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const

/**
 * Converts ASCII digits (0-9) to Bangla digits (০-৯) while preserving exact decimal precision.
 */
export function toBn(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit)
}

export function formatNumericDisplay(value: string | number, language: string): string {
  const raw = String(value)
  return language.startsWith('bn') ? toBn(raw) : raw
}

export function formatTimestamp(iso: string | null | undefined, language: string): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  try {
    return new Intl.DateTimeFormat(language.startsWith('bn') ? 'bn-BD' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed)
  } catch {
    return iso
  }
}

export function formatDate(iso: string | null | undefined, language: string): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  try {
    return new Intl.DateTimeFormat(language.startsWith('bn') ? 'bn-BD' : 'en-US', {
      dateStyle: 'medium',
    }).format(parsed)
  } catch {
    return iso.slice(0, 10)
  }
}

export function getTodayLocalDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
