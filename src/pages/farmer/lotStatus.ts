import type { Transaction, User } from '../../api/types'

export const MAX_DISPUTE_REASON_LENGTH = 2000

export function canFarmerDisputeLot(
  lot: Pick<Transaction, 'farmer_id' | 'status'> | undefined,
  user: Pick<User, 'id' | 'role'> | null | undefined,
): boolean {
  if (!lot || !user) return false
  if (user.role !== 'farmer') return false
  if (!lot.farmer_id || lot.farmer_id !== user.id) return false
  return lot.status === 'pending'
}

export const KNOWN_LOT_STATUSES = [
  'pending',
  'confirmed',
  'released',
  'rejected',
  'unconfirmed',
  'disputed',
] as const

export type KnownLotStatus = (typeof KNOWN_LOT_STATUSES)[number]

export function isKnownLotStatus(status: string): status is KnownLotStatus {
  return (KNOWN_LOT_STATUSES as readonly string[]).includes(status)
}

export function isValidLotRouteId(id: string | undefined): id is string {
  if (!id) return false
  return /^[A-Za-z0-9_-]{3,128}$/.test(id.trim())
}

export function resolveBuyerDisplayName(
  item: Pick<Transaction, 'buyer_id' | 'buyer_name'>,
  buyerNameMap: ReadonlyMap<string, string>,
): string | null {
  if (typeof item.buyer_name === 'string' && item.buyer_name.trim()) {
    return item.buyer_name.trim()
  }
  const fromBuyers = buyerNameMap.get(item.buyer_id)
  if (fromBuyers && fromBuyers.trim()) {
    return fromBuyers.trim()
  }
  return null
}

export function formatShortLotId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id
}
