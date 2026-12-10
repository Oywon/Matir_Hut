import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { ToastContext } from './toastContextValue'
import type { ToastContextValue, ToastInput, ToastItem, ToastType } from './toastContextValue'

const DEFAULT_DURATIONS_MS: Record<ToastType, number> = {
  success: 5000,
  info: 5000,
  warning: 7000,
  error: 10000,
}

const MAX_VISIBLE_TOASTS = 4

function buildDedupeKey(type: ToastType, message: string, customKey?: string): string {
  if (customKey) return `${type}:${customKey}`
  return `${type}:${message.trim().toLowerCase()}`
}

function ToastTypeIcon({ type }: { type: ToastType }) {
  switch (type) {
    case 'success':
      return <CheckCircle2 size={18} aria-hidden="true" />
    case 'error':
      return <AlertCircle size={18} aria-hidden="true" />
    case 'warning':
      return <AlertTriangle size={18} aria-hidden="true" />
    case 'info':
      return <Info size={18} aria-hidden="true" />
  }
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: readonly ToastItem[]
  onDismiss: (id: string) => void
}) {
  const { t } = useTranslation()

  const politeToasts = toasts.filter((item) => item.type !== 'error')
  const assertiveToasts = toasts.filter((item) => item.type === 'error')

  const renderToastCard = (item: ToastItem, role: 'status' | 'alert') => {
    const typeLabel = t(`toasts.types.${item.type}`, { defaultValue: item.type })
    const dismissLabel = t('toasts.dismissLabel', { defaultValue: 'বিজ্ঞপ্তি বন্ধ করুন' })

    return (
      <div
        key={item.id}
        className={`toast-item toast-type-${item.type}`}
        role={role}
        data-toast-type={item.type}
      >
        <span className="toast-icon">
          <ToastTypeIcon type={item.type} />
        </span>
        <div className="toast-content">
          <strong className="toast-type-label">{typeLabel}</strong>
          <span className="toast-message">{item.message}</span>
        </div>
        <button
          type="button"
          className="toast-dismiss touch-target"
          onClick={() => onDismiss(item.id)}
          aria-label={dismissLabel}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <aside
      className="toast-viewport"
      aria-label={t('toasts.regionLabel', { defaultValue: 'বিজ্ঞপ্তি বার্তা' })}
    >
      <div aria-live="polite" aria-atomic="false" className="toast-live-group">
        {politeToasts.map((item) => renderToastCard(item, 'status'))}
      </div>
      <div aria-live="assertive" aria-atomic="false" className="toast-live-group">
        {assertiveToasts.map((item) => renderToastCard(item, 'alert'))}
      </div>
    </aside>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const toastsRef = useRef<ToastItem[]>([])
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const sequenceRef = useRef(0)

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id)
      const nextList = toastsRef.current.filter((item) => item.id !== id)
      toastsRef.current = nextList
      setToasts(nextList)
    },
    [clearTimer],
  )

  const clearAll = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer)
    }
    timersRef.current.clear()
    toastsRef.current = []
    setToasts([])
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const scheduleAutoDismiss = useCallback(
    (id: string, durationMs: number | null | undefined, type: ToastType) => {
      const effectiveDuration = durationMs === undefined ? DEFAULT_DURATIONS_MS[type] : durationMs
      if (effectiveDuration === null || effectiveDuration <= 0) {
        return
      }
      clearTimer(id)
      const timer = setTimeout(() => {
        timersRef.current.delete(id)
        const nextList = toastsRef.current.filter((item) => item.id !== id)
        toastsRef.current = nextList
        setToasts(nextList)
      }, effectiveDuration)
      timersRef.current.set(id, timer)
    },
    [clearTimer],
  )

  const toast = useCallback(
    ({ type, message, dedupeKey, durationMs }: ToastInput): string => {
      const trimmedMessage = message.trim()
      if (!trimmedMessage) return ''

      const normalizedKey = buildDedupeKey(type, trimmedMessage, dedupeKey)
      const existing = toastsRef.current.find((item) => item.dedupeKey === normalizedKey)
      if (existing) {
        scheduleAutoDismiss(existing.id, durationMs, type)
        return existing.id
      }

      sequenceRef.current += 1
      const nextId = `toast-${sequenceRef.current}`

      const nextItem: ToastItem = {
        id: nextId,
        type,
        message: trimmedMessage,
        dedupeKey: normalizedKey,
        createdAt: Date.now(),
      }

      const appended = [...toastsRef.current, nextItem]
      if (appended.length > MAX_VISIBLE_TOASTS) {
        const overflowCount = appended.length - MAX_VISIBLE_TOASTS
        const evicted = appended.slice(0, overflowCount)
        for (const oldItem of evicted) {
          clearTimer(oldItem.id)
        }
        toastsRef.current = appended.slice(overflowCount)
      } else {
        toastsRef.current = appended
      }

      setToasts(toastsRef.current)
      scheduleAutoDismiss(nextId, durationMs, type)
      return nextId
    },
    [clearTimer, scheduleAutoDismiss],
  )

  const success = useCallback(
    (message: string, options?: Omit<ToastInput, 'type' | 'message'>) =>
      toast({ ...options, type: 'success', message }),
    [toast],
  )

  const error = useCallback(
    (message: string, options?: Omit<ToastInput, 'type' | 'message'>) =>
      toast({ ...options, type: 'error', message }),
    [toast],
  )

  const warning = useCallback(
    (message: string, options?: Omit<ToastInput, 'type' | 'message'>) =>
      toast({ ...options, type: 'warning', message }),
    [toast],
  )

  const info = useCallback(
    (message: string, options?: Omit<ToastInput, 'type' | 'message'>) =>
      toast({ ...options, type: 'info', message }),
    [toast],
  )

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      toast,
      success,
      error,
      warning,
      info,
      dismiss,
      clearAll,
    }),
    [toasts, toast, success, error, warning, info, dismiss, clearAll],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}
