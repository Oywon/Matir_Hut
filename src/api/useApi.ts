import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, apiRequest, clearAuthTokens, storeAuthTokens } from './client'
import { ENDPOINTS, UNAVAILABLE_ENDPOINTS } from './endpoints'
import type {
  Alert,
  Appeal,
  AppealCreatePayload,
  AppealDecisionPayload,
  AssistantAnswerResponse,
  AuditHistoryResponse,
  AuthResponse,
  BulkConfirmPayload,
  BulkConfirmResponse,
  BulkPreviewResponse,
  BuyerOption,
  CaseCreatePayload,
  CaseDecisionPayload,
  CaseEvidence,
  CaseEvidenceCreatePayload,
  ConfirmationPayload,
  EvidencePackage,
  KnowledgeDocument,
  KnowledgeDocumentCreatePayload,
  LoginPayload,
  Lot,
  MarketObservationCreatePayload,
  MarketObservationResponse,
  ModerationCase,
  NotificationItem,
  OtpVerifyPayload,
  OtpVerifyResponse,
  PasswordResetConfirmPayload,
  PriceInputResponse,
  PriceInputUpsertPayload,
  PriceQueryParams,
  PriceRange,
  PublicMarketSummary,
  RadarResponse,
  RegisterPayload,
  RegistrationPendingResponse,
  SaleCreatePayload,
  StockDeclaration,
  StockMovementCreate,
  StockMovementResponse,
  Transaction,
  User,
} from './types'

function resolveAbortSignal(input?: AbortSignal | { signal?: AbortSignal }): AbortSignal | undefined {
  if (input instanceof AbortSignal) return input
  if (input && typeof input === 'object' && input.signal instanceof AbortSignal) {
    return input.signal
  }
  return undefined
}

export const apiClient = {
  // Authentication & user
  login: async (payload: LoginPayload): Promise<AuthResponse> => {
    const data = await apiRequest<AuthResponse>(ENDPOINTS.auth.login, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    })
    storeAuthTokens(data)
    return data
  },

  register: async (payload: RegisterPayload): Promise<AuthResponse | RegistrationPendingResponse> => {
    const data = await apiRequest<AuthResponse | RegistrationPendingResponse>(ENDPOINTS.auth.register, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    })
    if ('access_token' in data) {
      storeAuthTokens(data)
    }
    return data
  },

  logout: async (): Promise<void> => {
    try {
      await apiRequest<void>(ENDPOINTS.auth.logout, { method: 'POST', skipRefreshRetry: true })
    } finally {
      clearAuthTokens()
    }
  },

  getMe: (): Promise<User> => apiRequest<User>(ENDPOINTS.users.me),

  getBuyers: (signalOrContext?: AbortSignal | { signal?: AbortSignal }): Promise<BuyerOption[]> =>
    apiRequest<BuyerOption[]>(ENDPOINTS.users.buyers, {
      signal: resolveAbortSignal(signalOrContext),
    }),

  requestOtp: (phone: string, purpose: 'phone_verification' | 'password_reset' = 'phone_verification') =>
    apiRequest<{ message: string }>(
      purpose === 'password_reset'
        ? ENDPOINTS.auth.requestPasswordReset
        : ENDPOINTS.auth.requestPhoneVerification,
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
        skipAuth: true,
      },
    ),

  verifyOtp: async (payload: OtpVerifyPayload): Promise<OtpVerifyResponse> => {
    const data = await apiRequest<OtpVerifyResponse>(ENDPOINTS.auth.confirmPhoneVerification, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    })
    if (data.access_token) {
      storeAuthTokens({ access_token: data.access_token, refresh_token: data.refresh_token })
    }
    return data
  },

  confirmPasswordReset: (payload: PasswordResetConfirmPayload) =>
    apiRequest<{ message: string }>(ENDPOINTS.auth.confirmPasswordReset, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    }),

  // Prices
  getFairPrice: (
    { district, upazila, crop = 'onion' }: PriceQueryParams,
    signal?: AbortSignal,
  ): Promise<PriceRange> => {
    const query = new URLSearchParams({ upazila, crop })
    if (district) {
      query.set('district', district)
    }
    return apiRequest<PriceRange>(`${ENDPOINTS.prices.fairRange}?${query.toString()}`, {
      skipAuth: true,
      signal,
    })
  },

  /**
   * Backend does not provide a historical time-series endpoint.
   * Rejects explicitly with ApiError(501, isUnavailableEndpoint: true) instead of inventing a path.
   */
  getPriceSeries: (): Promise<never> =>
    Promise.reject(
      new ApiError(UNAVAILABLE_ENDPOINTS.getPriceSeries, {
        status: 501,
        isUnavailableEndpoint: true,
      }),
    ),

  upsertCostInput: (payload: PriceInputUpsertPayload): Promise<PriceInputResponse> =>
    apiRequest<PriceInputResponse>(ENDPOINTS.prices.adminCostInput, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createMarketObservation: (payload: MarketObservationCreatePayload): Promise<MarketObservationResponse> =>
    apiRequest<MarketObservationResponse>(ENDPOINTS.prices.adminObservations, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Transactions & lots
  createTransaction: (payload: SaleCreatePayload): Promise<Transaction> =>
    apiRequest<Transaction>(ENDPOINTS.transactions.create, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  /**
   * Direct POST /inventory/lots does not exist; maps to farmer sale submission (POST /transactions).
   * A verified InventoryLot is created only when the assigned buyer confirms the transaction.
   */
  createLot: (payload: SaleCreatePayload): Promise<Transaction> =>
    apiRequest<Transaction>(ENDPOINTS.transactions.create, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransactions: (signalOrContext?: AbortSignal | { signal?: AbortSignal }): Promise<Transaction[]> =>
    apiRequest<Transaction[]>(ENDPOINTS.transactions.list, {
      signal: resolveAbortSignal(signalOrContext),
    }),

  /**
   * Backend GET /inventory/lots returns 403 for farmers and no single-item GET /transactions/{id} exists;
   * fetches the authenticated farmer's own sales from GET /transactions and locates matching id.
   */
  getFarmerLot: async (lotId: string, signal?: AbortSignal): Promise<Transaction> => {
    const items = await apiRequest<Transaction[]>(ENDPOINTS.transactions.list, { signal })
    const match = items.find((item) => item.id === lotId)
    if (!match) {
      throw new ApiError('Lot not found', { status: 404 })
    }
    return match
  },

  getTransactionHistory: (
    transactionId: string,
    signalOrContext?: AbortSignal | { signal?: AbortSignal },
  ): Promise<AuditHistoryResponse> =>
    apiRequest<AuditHistoryResponse>(ENDPOINTS.transactions.history(transactionId), {
      signal: resolveAbortSignal(signalOrContext),
    }),

  confirmLot: (transactionId: string): Promise<Transaction> =>
    apiRequest<Transaction>(ENDPOINTS.transactions.confirm(transactionId), {
      method: 'POST',
      body: JSON.stringify({ confirm: true } satisfies ConfirmationPayload),
    }),

  /**
   * Backend uses POST /transactions/{id}/confirm with { confirm: false, reason } for both rejecting and disputing.
   */
  rejectLot: (
    transactionId: string,
    reasonOrPayload: string | { reason: string },
  ): Promise<Transaction> => {
    const reason = typeof reasonOrPayload === 'string' ? reasonOrPayload : reasonOrPayload.reason
    return apiRequest<Transaction>(ENDPOINTS.transactions.confirm(transactionId), {
      method: 'POST',
      body: JSON.stringify({ confirm: false, reason } satisfies ConfirmationPayload),
    })
  },

  disputeLot: (transactionId: string, reason: string): Promise<Transaction> =>
    apiRequest<Transaction>(ENDPOINTS.transactions.confirm(transactionId), {
      method: 'POST',
      body: JSON.stringify({ confirm: false, reason } satisfies ConfirmationPayload),
    }),

  getLots: async (signalOrContext?: AbortSignal | { signal?: AbortSignal }): Promise<Lot[]> => {
    const lots = await apiRequest<Lot[]>(ENDPOINTS.inventory.lots, {
      signal: resolveAbortSignal(signalOrContext),
    })
    if (!Array.isArray(lots)) {
      throw new ApiError('Unexpected inventory lots response', { status: 500 })
    }
    return lots
  },

  /**
   * Backend does not expose GET /inventory/lots/{lotId}; retrieves collection via GET /inventory/lots
   * and locates the matching lot client-side without inventing a backend route.
   */
  getLot: async (
    lotId: string,
    signalOrContext?: AbortSignal | { signal?: AbortSignal },
  ): Promise<Lot> => {
    const lots = await apiRequest<Lot[]>(ENDPOINTS.inventory.lots, {
      signal: resolveAbortSignal(signalOrContext),
    })
    if (!Array.isArray(lots)) {
      throw new ApiError('Unexpected inventory lots response', { status: 500 })
    }
    const match = lots.find((lot) => lot.id === lotId)
    if (!match) {
      throw new ApiError('Lot not found', { status: 404 })
    }
    return match
  },

  declareStock: (lotId: string, payload: StockDeclaration): Promise<Lot> =>
    apiRequest<Lot>(ENDPOINTS.inventory.declare(lotId), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordRelease: (lotId: string, payload: StockMovementCreate): Promise<StockMovementResponse> =>
    apiRequest<StockMovementResponse>(ENDPOINTS.inventory.movements(lotId), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewBulkLots: (file: File): Promise<BulkPreviewResponse> => {
    const formData = new FormData()
    formData.append('file', file)
    return apiRequest<BulkPreviewResponse>(ENDPOINTS.bulkLots.preview, {
      method: 'POST',
      body: formData,
    })
  },

  confirmBulkLots: (payload: BulkConfirmPayload): Promise<BulkConfirmResponse> =>
    apiRequest<BulkConfirmResponse>(ENDPOINTS.bulkLots.confirm, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLotHistory: (
    lotId: string,
    signalOrContext?: AbortSignal | { signal?: AbortSignal },
  ): Promise<AuditHistoryResponse> =>
    apiRequest<AuditHistoryResponse>(ENDPOINTS.inventory.history(lotId), {
      signal: resolveAbortSignal(signalOrContext),
    }),

  // Alerts, Radar & notifications
  getRadar: (): Promise<RadarResponse> => apiRequest<RadarResponse>(ENDPOINTS.moderation.radar),

  getNotifications: async (
    signalOrContext?: AbortSignal | { signal?: AbortSignal },
  ): Promise<NotificationItem[]> => {
    const items = await apiRequest<NotificationItem[]>(ENDPOINTS.notifications.list, {
      signal: resolveAbortSignal(signalOrContext),
    })
    if (!Array.isArray(items)) {
      throw new ApiError('Unexpected notifications response', { status: 500 })
    }
    return items
  },

  markNotificationRead: (notificationId: string) =>
    apiRequest<{ id: string; read_at: string }>(ENDPOINTS.notifications.markRead(notificationId), {
      method: 'POST',
    }),

  /**
   * Backend splits Radar screening flags (GET /moderation/radar) and user notifications (GET /notifications).
   * Calls the appropriate verified endpoint based on scope.
   */
  getAlerts: async (
    scope: 'radar' | 'notifications' = 'notifications',
    signal?: AbortSignal,
  ): Promise<Alert[]> => {
    if (scope === 'radar') {
      const radar = await apiRequest<RadarResponse>(ENDPOINTS.moderation.radar, { signal })
      return (Array.isArray(radar.flags) ? radar.flags : []).map((flag) => ({
        ...flag,
        kind: 'radar' as const,
      }))
    }
    const items = await apiRequest<NotificationItem[]>(ENDPOINTS.notifications.list, { signal })
    if (!Array.isArray(items)) {
      throw new ApiError('Unexpected alerts response', { status: 500 })
    }
    return items.map((item) => ({ ...item, kind: 'notification' as const }))
  },

  // Moderation & appeals
  getCases: (): Promise<ModerationCase[]> => apiRequest<ModerationCase[]>(ENDPOINTS.moderation.cases),

  openCase: (payload: CaseCreatePayload): Promise<ModerationCase> =>
    apiRequest<ModerationCase>(ENDPOINTS.moderation.cases, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postDecision: (caseId: string, payload: CaseDecisionPayload): Promise<ModerationCase> =>
    apiRequest<ModerationCase>(ENDPOINTS.moderation.decision(caseId), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postAppeal: (caseId: string, payload: AppealCreatePayload): Promise<Appeal> =>
    apiRequest<Appeal>(ENDPOINTS.moderation.appeal(caseId), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postAppealDecision: (caseId: string, payload: AppealDecisionPayload): Promise<Appeal> =>
    apiRequest<Appeal>(ENDPOINTS.moderation.appealDecision(caseId), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addCaseEvidence: (caseId: string, payload: CaseEvidenceCreatePayload): Promise<CaseEvidence> =>
    apiRequest<CaseEvidence>(ENDPOINTS.moderation.evidence(caseId), {
      method: 'POST',
      body: JSON.stringify({ evidence_type: payload.evidence_type ?? 'text', description: payload.description }),
    }),

  getCaseEvidencePackage: (caseId: string): Promise<EvidencePackage> =>
    apiRequest<EvidencePackage>(ENDPOINTS.moderation.evidencePackage(caseId)),

  // Public & knowledge
  getPublicSummary: (district = 'Faridpur', crop = 'onion'): Promise<PublicMarketSummary> => {
    const query = new URLSearchParams({ district, crop })
    return apiRequest<PublicMarketSummary>(`${ENDPOINTS.publicSummary}?${query.toString()}`, {
      skipAuth: true,
    })
  },

  getAssistantAnswer: (question: string, topK = 5): Promise<AssistantAnswerResponse> => {
    const query = new URLSearchParams({ question, top_k: String(topK) })
    return apiRequest<AssistantAnswerResponse>(`${ENDPOINTS.knowledge.assistantAnswer}?${query.toString()}`, {
      skipAuth: true,
    })
  },

  createKnowledgeDocument: (payload: KnowledgeDocumentCreatePayload): Promise<KnowledgeDocument> =>
    apiRequest<KnowledgeDocument>(ENDPOINTS.knowledge.documents, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  publishKnowledgeDocument: (documentId: string) =>
    apiRequest<{ id: string; is_public: boolean; is_verified: boolean; verified_at: string; content_sha256: string }>(
      ENDPOINTS.knowledge.publish(documentId),
      { method: 'POST' },
    ),

  expirePendingTransactions: () =>
    apiRequest<{ expired_count: number }>(ENDPOINTS.transactions.expirePending, { method: 'POST' }),
}

export function useApi() {
  const queryClient = useQueryClient()

  return {
    client: apiClient,
    invalidateAll: () => queryClient.invalidateQueries(),
  }
}

export function useFairPriceQuery(
  params: PriceQueryParams,
  options: { enabled?: boolean; dateKey?: string } = {},
) {
  return useQuery({
    queryKey: [
      'fair-range',
      params.district ?? '',
      params.upazila,
      params.crop ?? 'onion',
      options.dateKey ?? '',
    ],
    queryFn: ({ signal }) => apiClient.getFairPrice(params, signal),
    enabled: options.enabled ?? Boolean(params.upazila),
  })
}

export function usePublicSummaryQuery(district = 'Faridpur', crop = 'onion') {
  return useQuery({
    queryKey: ['public-summary', district, crop],
    queryFn: () => apiClient.getPublicSummary(district, crop),
  })
}

export function useLotsQuery(enabled = true) {
  return useQuery({
    queryKey: ['lots'],
    queryFn: ({ signal }) => apiClient.getLots(signal),
    enabled,
  })
}

export function useBuyerLotQuery(lotId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['buyer-lot', lotId ?? ''],
    queryFn: ({ signal }) => apiClient.getLot(lotId ?? '', signal),
    enabled: enabled && Boolean(lotId),
  })
}

export function useTransactionsQuery(enabled = true) {
  return useQuery({
    queryKey: ['transactions'],
    queryFn: ({ signal }) => apiClient.getTransactions(signal),
    enabled,
  })
}

export function useFarmerLotQuery(lotId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['farmer-lot', lotId ?? ''],
    queryFn: ({ signal }) => apiClient.getFarmerLot(lotId ?? '', signal),
    enabled: enabled && Boolean(lotId),
  })
}

export function useTransactionHistoryQuery(transactionId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['transaction-history', transactionId ?? ''],
    queryFn: ({ signal }) => apiClient.getTransactionHistory(transactionId ?? '', signal),
    enabled: enabled && Boolean(transactionId),
  })
}

export function useDisputeLotMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ transactionId, reason }: { transactionId: string; reason: string }) =>
      apiClient.disputeLot(transactionId, reason),
    onSuccess: async (_updated, { transactionId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['farmer-lot', transactionId] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['transaction-history', transactionId] }),
      ])
    },
  })
}

export function useConfirmLotMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (transactionId: string) => apiClient.confirmLot(transactionId),
    onSuccess: async (updated) => {
      queryClient.setQueryData<Transaction[]>(['transactions'], (previous) =>
        previous ? previous.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) : previous,
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['lots'] }),
      ])
    },
  })
}

export function useRejectLotMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ transactionId, reason }: { transactionId: string; reason: string }) =>
      apiClient.rejectLot(transactionId, { reason }),
    onSuccess: async (updated) => {
      queryClient.setQueryData<Transaction[]>(['transactions'], (previous) =>
        previous ? previous.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) : previous,
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['lots'] }),
      ])
    },
  })
}

export function useBuyersQuery(enabled = true) {
  return useQuery({
    queryKey: ['buyers'],
    queryFn: ({ signal }) => apiClient.getBuyers(signal),
    enabled,
  })
}

export function useRadarQuery(enabled = true) {
  return useQuery({
    queryKey: ['radar'],
    queryFn: apiClient.getRadar,
    enabled,
  })
}

export function useNotificationsQuery(enabled = true) {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: ({ signal }) => apiClient.getNotifications(signal),
    enabled,
  })
}

export function useMarkNotificationReadMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (notificationId: string) => apiClient.markNotificationRead(notificationId),
    onSuccess: async (updated) => {
      queryClient.setQueryData<NotificationItem[]>(['notifications'], (previous) =>
        previous
          ? previous.map((item) =>
              item.id === updated.id ? { ...item, read_at: updated.read_at } : item,
            )
          : previous,
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['buyer-alerts'] }),
      ])
    },
  })
}

export function useBuyerAlertsQuery(enabled = true) {
  return useQuery({
    queryKey: ['buyer-alerts'],
    queryFn: ({ signal }) => apiClient.getAlerts('notifications', signal),
    enabled,
  })
}

export function usePostAppealMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ caseId, reason }: { caseId: string; reason: string }) =>
      apiClient.postAppeal(caseId, { reason }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['buyer-alerts'] }),
      ])
    },
  })
}

export function useDeclareStockMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ lotId, payload }: { lotId: string; payload: StockDeclaration }) =>
      apiClient.declareStock(lotId, payload),
    onSuccess: async (updatedLot, { lotId }) => {
      queryClient.setQueryData(['buyer-lot', lotId], updatedLot)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lots'] }),
        queryClient.invalidateQueries({ queryKey: ['buyer-lot', lotId] }),
        queryClient.invalidateQueries({ queryKey: ['lot-history', lotId] }),
      ])
    },
  })
}

export function useRecordReleaseMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ lotId, payload }: { lotId: string; payload: StockMovementCreate }) =>
      apiClient.recordRelease(lotId, payload),
    onSuccess: async (result, { lotId }) => {
      queryClient.setQueryData<Lot | undefined>(['buyer-lot', lotId], (previous) =>
        previous
          ? {
              ...previous,
              remaining_quantity_kg: result.remaining_quantity_kg,
            }
          : previous,
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lots'] }),
        queryClient.invalidateQueries({ queryKey: ['buyer-lot', lotId] }),
        queryClient.invalidateQueries({ queryKey: ['lot-history', lotId] }),
      ])
    },
  })
}

export function useBulkPreviewMutation() {
  return useMutation({
    mutationFn: (file: File) => apiClient.previewBulkLots(file),
  })
}

export function useBulkConfirmMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (batchId: string) => apiClient.confirmBulkLots({ batch_id: batchId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['lots'] }),
      ])
    },
  })
}
