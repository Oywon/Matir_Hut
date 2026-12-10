import { useContext } from 'react'
import { ToastContext } from './toastContextValue'

export function useToast() {
  return useContext(ToastContext)
}

export { ToastProvider, ToastViewport } from './ToastProvider'
export type { ToastContextValue, ToastInput, ToastItem, ToastType } from './toastContextValue'
