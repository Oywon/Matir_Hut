import type { AlertLevel } from '../components'

export const CHART_COLORS = {
  forest: '#28301C',
  olive: '#323D25',
  moss: '#65734B',
  corridorFill: '#D2CF9A',
  corridorStroke: '#89945F',
  gold: '#9A7E3B',
  slate: '#3A5A70',
  red: '#BD4D3B',
  grid: '#E8EDE5',
  axisText: '#62694F',
  alertGreen: '#4D8258',
  alertYellow: '#C9A23F',
  alertOrange: '#D97736',
  alertRed: '#BD4D3B',
} as const

export const ALERT_SERIES_COLOR: Record<AlertLevel, string> = {
  green: CHART_COLORS.alertGreen,
  yellow: CHART_COLORS.alertYellow,
  orange: CHART_COLORS.alertOrange,
  red: CHART_COLORS.alertRed,
}

export const ALERT_LEVEL_ORDER: AlertLevel[] = ['green', 'yellow', 'orange', 'red']

export function formatBdt(value: number): string {
  return `৳${new Intl.NumberFormat('bn-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`
}

export function formatKg(value: number): string {
  return `${new Intl.NumberFormat('bn-BD', {
    maximumFractionDigits: 1,
  }).format(value)} কেজি`
}

export function formatCountBn(value: number): string {
  return new Intl.NumberFormat('bn-BD').format(value)
}

export function formatShortDateBn(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return new Intl.DateTimeFormat('bn-BD', {
    day: 'numeric',
    month: 'short',
  }).format(parsed)
}
