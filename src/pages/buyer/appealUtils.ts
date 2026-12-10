import type { Alert } from '../../api/types'

export const MAX_APPEAL_REASON_LENGTH = 1000

export function getAlertIdentifier(alert: Alert): string {
  return alert.kind === 'notification' ? alert.id : `${alert.type}:${alert.entity_id}`
}

export function extractAlertCaseId(alert: Alert | undefined): string | null {
  if (!alert) return null
  if ('moderation_case_id' in alert && typeof alert.moderation_case_id === 'string') {
    const trimmed = alert.moderation_case_id.trim()
    return trimmed || null
  }
  const maybeCaseId = (alert as unknown as Record<string, unknown>).case_id
  if (typeof maybeCaseId === 'string' && maybeCaseId.trim()) {
    return maybeCaseId.trim()
  }
  return null
}
