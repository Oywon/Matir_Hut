import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../api/client'

export const TOUR = [
  { role: 'farmer', path: '/market', key: 'price' },
  { role: 'farmer', path: '/farmer/sale', key: 'sale' },
  { role: 'buyer', path: '/buyer/pending', key: 'confirm' },
  { role: 'buyer', path: '/buyer/lots', key: 'stock' },
  { role: 'admin', path: '/admin', key: 'audit' },
  { role: 'moderator', path: '/moderator', key: 'moderator' },
  { role: 'authority', path: '/authority', key: 'authority' },
  { role: null, path: '/simulation', key: 'simulation' },
] as const

const TOUR_STORAGE = 'matir-hut-tour-step'
let fallbackStep = -1

export function readTourStep(): number {
  try {
    const saved = sessionStorage.getItem(TOUR_STORAGE)
    return saved === null ? fallbackStep : Number(saved)
  } catch {
    return fallbackStep
  }
}

export function saveTourStep(index: number) {
  fallbackStep = index
  try {
    if (index < 0) sessionStorage.removeItem(TOUR_STORAGE)
    else sessionStorage.setItem(TOUR_STORAGE, String(index))
  } catch {
    // The tour still works within the page session when storage is blocked.
  }
}

export function useDemoStatus(enabled = true) {
  return useQuery({
    queryKey: ['demo-status'],
    queryFn: ({ signal }) => apiRequest<{ enabled: boolean; accounts: Record<string, string> }>(
      '/demo/status', { skipAuth: true, signal },
    ),
    enabled,
    retry: false,
  })
}
