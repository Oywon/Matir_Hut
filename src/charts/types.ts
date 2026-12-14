import type { AlertLevel } from '../components'

export type ChartProvenance = {
  sourceLabel: string
  updatedAt: string | Date
  simulated: boolean
  calculationTitle?: string
  calculationSteps: string[]
  uncertaintyNote?: string
}

export type BaseChartProps<T> = {
  data?: T[]
  provenance?: ChartProvenance
  title?: string
  subtitle?: string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  className?: string
}

export type FairPricePoint = {
  date: string
  fairMin: number
  fairMax: number
  fairMid: number
  farmerPrice?: number | null
}

export type PriceSpreadPoint = {
  date: string
  farmGate: number
  wholesale: number
  retail: number
}

export type TrendPoint = {
  date: string
  minimum: number
  maximum: number
  average: number
  observation_count: number
  source_label: string
  simulated: boolean
}

export type AlertTimelinePoint = {
  date: string
  green: number
  yellow: number
  orange: number
  red: number
}

export type LotAgeBucket = {
  ageBand: string
  lotCount: number
  quantityKg: number
  suppressed?: boolean
}

export type ReleaseComparisonPoint = {
  period: string
  declaredKg: number
  actualKg: number
}

export type AlertTimelineFilterHandlers = {
  activeLevel?: AlertLevel | null
  onSelectPoint?: (point: AlertTimelinePoint) => void
  onSelectLevel?: (level: AlertLevel) => void
}

export type LotAgeFilterHandlers = {
  selectedAgeBand?: string | null
  onSelectBucket?: (bucket: LotAgeBucket) => void
}
