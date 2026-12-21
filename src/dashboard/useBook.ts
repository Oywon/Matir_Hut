import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '../api/client'
import { apiClient } from '../api/useApi'
import { changeDemo, demoBook } from './preview'
import type { Action } from './preview'
import type { Book, Role } from './ledger'

export type Command = Action | { type: 'declare'; lot: string; location: string; day: string }

async function submit(action: Command) {
  switch (action.type) {
    case 'sell':
      return apiClient.createTransaction(action.data)
    case 'buy':
      return apiRequest('/dashboard/purchases', { method: 'POST', body: JSON.stringify(action.data) })
    case 'cost':
      return apiRequest('/dashboard/sales/' + action.id + '/cost', {
        method: 'PUT',
        body: JSON.stringify({ cost: action.cost }),
      })
    case 'declare':
      return apiClient.declareStock(action.lot, {
        purpose: 'resale',
        storage_location: action.location,
        expected_release_date: action.day,
      })
    case 'confirm':
      return action.confirm
        ? apiClient.confirmLot(action.id)
        : apiClient.rejectLot(action.id, action.reason || 'Buyer disputed this sale')
    case 'read':
      return apiClient.markNotificationRead(action.id)
    case 'resale':
      return apiClient.recordRelease(action.lot, {
        movement_type: 'release',
        quantity_kg: action.kg,
        resale_per_kg: action.rate,
      })
  }
}

export function useBook(role: Role, owner: string | undefined) {
  const client = useQueryClient()
  const demo = !owner
  const key = ['dashboard', owner, role]
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => (demo ? demoBook(role) : apiRequest<Book>('/dashboard', { signal })),
    refetchInterval: demo ? false : 10000,
    refetchOnMount: 'always',
  })
  useEffect(() => {
    if (!demo) return
    const sync = () => client.setQueryData(['dashboard', owner, role], demoBook(role))
    window.addEventListener('storage', sync)
    window.addEventListener('demo-trades', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('demo-trades', sync)
    }
  }, [demo, role, owner, client])
  const buyers = useQuery({
    queryKey: ['dashboard-buyers', owner],
    queryFn: ({ signal }) => apiClient.getBuyers(signal),
    enabled: !demo && role === 'farmer',
  })
  const action = useMutation({
    mutationFn: async (command: Command) => {
      if (!demo) return submit(command)
      if (command.type === 'declare') throw Error()
      return changeDemo(command, role)
    },
    onSuccess: async () => {
      if (demo)
        client.removeQueries({
          queryKey: ['dashboard', owner, role === 'buyer' ? 'farmer' : 'buyer'],
          type: 'inactive',
        })
      else await client.invalidateQueries()
    },
    onError: () => client.invalidateQueries({ queryKey: key }),
  })
  return { query, buyers, action }
}
