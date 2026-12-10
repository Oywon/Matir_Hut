import { useContext } from 'react'
import { LowBandwidthContext } from './lowBandwidthContextValue'

export function useLowBandwidth() {
  return useContext(LowBandwidthContext)
}

export { LOW_BANDWIDTH_STORAGE_KEY } from './lowBandwidthContextValue'
export { LowBandwidthProvider } from './LowBandwidthProvider'
export type { LowBandwidthContextValue } from './lowBandwidthContextValue'
