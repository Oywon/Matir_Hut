import type { AlertLevel } from '../../components'

export type EscalationBriefingItem = {
  briefingId: string
  region: string
  alertLevel: AlertLevel
  indicatorSummary: string
  moderatorStatus: string
  updatedAt: string
  simulated: boolean
}

export type AuthorityOverviewModel = {
  district: string
  crop: string
  activeScreeningFlags: number
  escalatedCount: number
  suppressedGroupsCount: number
  calibrationStatus: string
  briefings: EscalationBriefingItem[]
  updatedAt: string
  isFallback: boolean
  fallbackReason?: string
}
