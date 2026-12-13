import { normalizeDigits } from '../../auth/phone'
import type { Lot } from '../../api/types'
import { isValidLotRouteId } from '../farmer/lotStatus'

export const MAX_MOVEMENT_NOTE_LENGTH = 1000

const MAX_QUANTITY_WHOLE_DIGITS = 9
const MAX_QUANTITY_DECIMAL_PLACES = 3

/**
 * Parses a Bangla or English decimal quantity compatible with DECIMAL(12, 3) > 0.
 * Returns the canonical ASCII decimal string if valid, otherwise null.
 */
export function parsePositiveDecimalKg(raw: string): string | null {
  const normalized = normalizeDigits(raw).trim()
  if (!normalized) return null
  if (!/^(?:\d+)(?:\.\d{1,3})?$/.test(normalized)) {
    return null
  }
  const [wholePart = '', fracPart = ''] = normalized.split('.')
  const strippedWhole = wholePart.replace(/^0+/, '') || '0'
  if (strippedWhole.length > MAX_QUANTITY_WHOLE_DIGITS || fracPart.length > MAX_QUANTITY_DECIMAL_PLACES) {
    return null
  }
  const milliKg = toMilliKgBigInt(normalized)
  if (milliKg === null || milliKg <= 0n) {
    return null
  }
  return normalized
}

/**
 * Converts a non-negative API quantity (up to 3 decimal places) into exact BigInt milli-kg.
 */
export function toMilliKgBigInt(quantity: string | number | null | undefined): bigint | null {
  if (quantity == null) return null
  const normalized = String(quantity).trim()
  if (!/^(?:\d+)(?:\.\d{1,3})?$/.test(normalized)) {
    return null
  }
  const [wholePart = '0', fracPart = ''] = normalized.split('.')
  const paddedFrac = fracPart.padEnd(3, '0')
  try {
    return BigInt(wholePart) * 1000n + BigInt(paddedFrac)
  } catch {
    return null
  }
}

export function formatMilliKg(milliKg: bigint): string {
  const negative = milliKg < 0n
  const abs = negative ? -milliKg : milliKg
  const whole = abs / 1000n
  const frac = (abs % 1000n).toString().padStart(3, '0')
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`
}

export function resolveCropLabel(crop: string, t: (key: string) => string): string {
  const key = `pages.buyerStockDeclaration.crops.${crop}`
  const translated = t(key)
  return translated === key ? crop : translated
}

export function resolvePurposeLabel(purpose: string, t: (key: string) => string): string {
  const key = `pages.buyerStockDeclaration.purposes.${purpose}`
  const translated = t(key)
  return translated === key ? purpose : translated
}

export type BuyerLotReleaseStatus =
  | 'declaration_required'
  | 'ready_for_release'
  | 'partially_released'
  | 'fully_released'
  | 'unknown'

export interface BuyerLotLifecycleState {
  isValidRouteId: boolean
  isDeclared: boolean
  canDeclare: boolean
  canRelease: boolean
  declarationStatus: 'declared' | 'pending_declaration'
  releaseStatus: BuyerLotReleaseStatus
  availableMilliKg: bigint | null
  originalMilliKg: bigint | null
}

/**
 * Derives UI action eligibility strictly from verified backend InventoryLot rules:
 * - Declaration is allowed only while lot.purpose is null/empty.
 * - Release is allowed only after declaration when remaining_quantity_kg > 0.
 */
export function deriveBuyerLotLifecycle(
  lot: Pick<Lot, 'id' | 'purpose' | 'original_quantity_kg' | 'remaining_quantity_kg'>,
): BuyerLotLifecycleState {
  const validId = isValidLotRouteId(lot.id)
  const isDeclared = Boolean(lot.purpose && lot.purpose.trim())
  const availableMilliKg = toMilliKgBigInt(lot.remaining_quantity_kg)
  const originalMilliKg = toMilliKgBigInt(lot.original_quantity_kg)

  let releaseStatus: BuyerLotReleaseStatus = 'declaration_required'
  if (isDeclared) {
    if (availableMilliKg === null || originalMilliKg === null) {
      releaseStatus = 'unknown'
    } else if (availableMilliKg <= 0n) {
      releaseStatus = 'fully_released'
    } else if (availableMilliKg < originalMilliKg) {
      releaseStatus = 'partially_released'
    } else {
      releaseStatus = 'ready_for_release'
    }
  }

  return {
    isValidRouteId: validId,
    isDeclared,
    canDeclare: validId && !isDeclared,
    canRelease: validId && isDeclared && availableMilliKg !== null && availableMilliKg > 0n,
    declarationStatus: isDeclared ? 'declared' : 'pending_declaration',
    releaseStatus,
    availableMilliKg,
    originalMilliKg,
  }
}
