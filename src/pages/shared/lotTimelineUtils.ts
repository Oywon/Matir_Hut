import type { LotEvent } from '../../api/types'

export const KNOWN_TIMELINE_EVENT_TYPES = [
  'submitted',
  'buyer_confirmed',
  'buyer_disputed',
  'expired_unconfirmed',
  'verified_lot_created',
  'inventory_declared',
  'stock_release',
  'stock_loss',
  'case_opened',
  'evidence_submitted',
  'evidence_file_submitted',
  'case_decided',
  'appeal_submitted',
  'appeal_decided',
] as const

export type KnownTimelineEventType = (typeof KNOWN_TIMELINE_EVENT_TYPES)[number]

export const SUPPORTED_TIMELINE_ACTOR_ROLES = ['farmer', 'buyer', 'moderator', 'system'] as const

export type TimelineActorRole = (typeof SUPPORTED_TIMELINE_ACTOR_ROLES)[number] | 'unknown'

export function isKnownTimelineEventType(eventType: string): eventType is KnownTimelineEventType {
  return (KNOWN_TIMELINE_EVENT_TYPES as readonly string[]).includes(eventType)
}

export function sanitizeEventType(eventType: string | null | undefined): string {
  if (!eventType) return 'unknown'
  const cleaned = Array.from(eventType)
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
    .trim()
  return cleaned || 'unknown'
}

export function parseEventPayload(event: LotEvent): Record<string, unknown> {
  if (event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)) {
    return event.payload
  }
  if (typeof event.payload_json === 'string' && event.payload_json.trim()) {
    try {
      const parsed: unknown = JSON.parse(event.payload_json)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return {}
    }
  }
  return {}
}

function normalizeStatusToken(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().toLowerCase()
  return /^[a-z0-9_]{2,40}$/.test(trimmed) ? trimmed : null
}

export function extractStatusTransition(event: LotEvent): {
  previousStatus: string | null
  newStatus: string | null
} {
  const payload = parseEventPayload(event)
  const previousStatus =
    normalizeStatusToken(event.previous_status) ?? normalizeStatusToken(payload.previous_status)
  const newStatus =
    normalizeStatusToken(event.new_status) ??
    normalizeStatusToken(payload.new_status) ??
    normalizeStatusToken(payload.status)

  return { previousStatus, newStatus }
}

export function resolveEventActorRole(
  event: LotEvent,
  participants?: { farmerId?: string | null; buyerId?: string | null },
): TimelineActorRole {
  const payload = parseEventPayload(event)
  const rawRole =
    typeof event.actor_role === 'string'
      ? event.actor_role
      : typeof payload.actor_role === 'string'
        ? payload.actor_role
        : null

  if (rawRole) {
    const normalized = rawRole.trim().toLowerCase()
    if ((SUPPORTED_TIMELINE_ACTOR_ROLES as readonly string[]).includes(normalized)) {
      return normalized as TimelineActorRole
    }
  }

  if (event.actor_id && participants?.farmerId && event.actor_id === participants.farmerId) {
    return 'farmer'
  }
  if (event.actor_id && participants?.buyerId && event.actor_id === participants.buyerId) {
    return 'buyer'
  }
  if (event.event_type === 'expired_unconfirmed' && !event.actor_id) {
    return 'system'
  }
  return 'unknown'
}

export function hasValidTimestamp(iso: string | null | undefined): iso is string {
  if (!iso || typeof iso !== 'string') return false
  return Number.isFinite(Date.parse(iso))
}

export function sortEventsChronologically(events: readonly LotEvent[]): LotEvent[] {
  return events
    .map((event, index) => ({
      event,
      index,
      timestampMs: hasValidTimestamp(event.occurred_at) ? Date.parse(event.occurred_at) : null,
    }))
    .sort((a, b) => {
      if (a.timestampMs !== null && b.timestampMs !== null) {
        if (a.timestampMs !== b.timestampMs) {
          return a.timestampMs - b.timestampMs
        }
        return a.index - b.index
      }
      if (a.timestampMs !== null) return -1
      if (b.timestampMs !== null) return 1
      return a.index - b.index
    })
    .map((entry) => entry.event)
}
