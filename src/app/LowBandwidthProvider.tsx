import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  LowBandwidthContext,
  getStoredLowBandwidth,
  persistLowBandwidth,
} from './lowBandwidthContextValue'
import type { LowBandwidthContextValue } from './lowBandwidthContextValue'

export function LowBandwidthProvider({ children }: { children: ReactNode }) {
  const [isLowBandwidth, setIsLowBandwidthState] = useState<boolean>(() => getStoredLowBandwidth())

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.lowBandwidth = isLowBandwidth ? 'true' : 'false'
    }
  }, [isLowBandwidth])

  const setLowBandwidth = useCallback((enabled: boolean) => {
    setIsLowBandwidthState(enabled)
    persistLowBandwidth(enabled)
  }, [])

  const toggleLowBandwidth = useCallback(() => {
    setIsLowBandwidthState((prev) => {
      const next = !prev
      persistLowBandwidth(next)
      return next
    })
  }, [])

  const value = useMemo<LowBandwidthContextValue>(
    () => ({
      isLowBandwidth,
      setLowBandwidth,
      toggleLowBandwidth,
    }),
    [isLowBandwidth, setLowBandwidth, toggleLowBandwidth],
  )

  return <LowBandwidthContext.Provider value={value}>{children}</LowBandwidthContext.Provider>
}
