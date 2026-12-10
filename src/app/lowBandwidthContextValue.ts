import { createContext } from 'react'

export const LOW_BANDWIDTH_STORAGE_KEY = 'swachchhohat_low_bandwidth'

export interface LowBandwidthContextValue {
  isLowBandwidth: boolean
  setLowBandwidth: (enabled: boolean) => void
  toggleLowBandwidth: () => void
}

export const DEFAULT_LOW_BANDWIDTH_CONTEXT: LowBandwidthContextValue = {
  isLowBandwidth: false,
  setLowBandwidth: () => {},
  toggleLowBandwidth: () => {},
}

export const LowBandwidthContext = createContext<LowBandwidthContextValue>(
  DEFAULT_LOW_BANDWIDTH_CONTEXT,
)

export function getStoredLowBandwidth(): boolean {
  try {
    return globalThis.localStorage?.getItem(LOW_BANDWIDTH_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function persistLowBandwidth(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(LOW_BANDWIDTH_STORAGE_KEY, enabled ? 'true' : 'false')
  } catch {
    // Ignore storage access failures in restricted environments
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.lowBandwidth = enabled ? 'true' : 'false'
  }
}
