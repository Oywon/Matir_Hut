import type { ReactNode } from 'react'

export type AlertLevel = 'green' | 'yellow' | 'orange' | 'red'

export type LotStatus =
  | 'pending'
  | 'confirmed'
  | 'disputed'
  | 'unconfirmed'
  | 'rejected'
  | 'released'

export type BadgeTone = 'neutral' | 'info' | 'green' | 'yellow' | 'orange' | 'red'

export type DataTableColumn<T> = {
  key: string
  header: ReactNode
  align?: 'left' | 'right'
  render: (row: T) => ReactNode
}

export const ALERT_LEVEL_META: Record<
  AlertLevel,
  { labelBn: string; labelEn: string; toneClass: string }
> = {
  green: {
    labelBn: 'স্বাভাবিক',
    labelEn: 'Normal',
    toneClass: 'sh-tone-green',
  },
  yellow: {
    labelBn: 'নজরদারি',
    labelEn: 'Watch (1 indicator)',
    toneClass: 'sh-tone-yellow',
  },
  orange: {
    labelBn: 'অস্বাভাবিক ধারা · পর্যালোচনা প্রয়োজন',
    labelEn: 'Unusual pattern · Review needed',
    toneClass: 'sh-tone-orange',
  },
  red: {
    labelBn: 'উর্ধ্বতন পর্যালোচনা',
    labelEn: 'Escalated by moderator',
    toneClass: 'sh-tone-red',
  },
}

export const LOT_STATUS_META: Record<LotStatus, { labelBn: string; tone: BadgeTone }> = {
  pending: { labelBn: 'অপেক্ষমাণ', tone: 'yellow' },
  confirmed: { labelBn: 'নিশ্চিত', tone: 'green' },
  disputed: { labelBn: 'বিরোধপূর্ণ', tone: 'red' },
  unconfirmed: { labelBn: 'অনিশ্চিত', tone: 'orange' },
  rejected: { labelBn: 'প্রত্যাখ্যাত', tone: 'red' },
  released: { labelBn: 'ছাড়কৃত', tone: 'info' },
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function formatNumberBn(value: number): string {
  return new Intl.NumberFormat('bn-BD').format(value)
}

export function formatLastUpdated(
  value: string | Date | null | undefined,
  locale: 'bn' | 'en' = 'bn',
): string {
  if (!value) return locale === 'bn' ? 'সময় উল্লেখ নেই' : 'Not recorded'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)

  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
