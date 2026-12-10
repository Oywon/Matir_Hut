import { createContext } from 'react'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

export interface ToastInput {
  type: ToastType
  message: string
  dedupeKey?: string
  durationMs?: number | null
}

export interface ToastItem {
  id: string
  type: ToastType
  message: string
  dedupeKey: string
  createdAt: number
}

export interface ToastContextValue {
  toasts: readonly ToastItem[]
  toast: (input: ToastInput) => string
  success: (message: string, options?: Omit<ToastInput, 'type' | 'message'>) => string
  error: (message: string, options?: Omit<ToastInput, 'type' | 'message'>) => string
  warning: (message: string, options?: Omit<ToastInput, 'type' | 'message'>) => string
  info: (message: string, options?: Omit<ToastInput, 'type' | 'message'>) => string
  dismiss: (id: string) => void
  clearAll: () => void
}

const noop = () => ''

export const DEFAULT_TOAST_CONTEXT: ToastContextValue = {
  toasts: [],
  toast: noop,
  success: noop,
  error: noop,
  warning: noop,
  info: noop,
  dismiss: () => {},
  clearAll: () => {},
}

export const ToastContext = createContext<ToastContextValue>(DEFAULT_TOAST_CONTEXT)
