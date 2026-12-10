export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

/**
 * Verified backend routes from backend/app/api.py (rooted at /api/v1).
 */
export const ENDPOINTS = {
  health: '/health',
  ready: '/ready',

  auth: {
    register: '/auth/register',
    login: '/auth/login',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    requestPhoneVerification: '/auth/phone-verification/request',
    confirmPhoneVerification: '/auth/phone-verification/confirm',
    requestPasswordReset: '/auth/password-reset/request',
    confirmPasswordReset: '/auth/password-reset/confirm',
  },

  users: {
    me: '/users/me',
    buyers: '/buyers',
  },

  prices: {
    fairRange: '/prices/fair-range',
    adminCostInput: '/admin/prices/cost-input',
    adminObservations: '/admin/prices/observations',
  },

  transactions: {
    list: '/transactions',
    create: '/transactions',
    confirm: (transactionId: string) => `/transactions/${encodeURIComponent(transactionId)}/confirm`,
    history: (transactionId: string) => `/transactions/${encodeURIComponent(transactionId)}/history`,
    expirePending: '/maintenance/transactions/expire-pending',
  },

  bulkLots: {
    preview: '/lots/bulk/preview',
    confirm: '/lots/bulk/confirm',
  },

  inventory: {
    lots: '/inventory/lots',
    declare: (lotId: string) => `/inventory/lots/${encodeURIComponent(lotId)}/declaration`,
    movements: (lotId: string) => `/inventory/lots/${encodeURIComponent(lotId)}/movements`,
    history: (lotId: string) => `/inventory/lots/${encodeURIComponent(lotId)}/history`,
  },

  notifications: {
    list: '/notifications',
    markRead: (notificationId: string) => `/notifications/${encodeURIComponent(notificationId)}/read`,
  },

  publicSummary: '/public/market-summary',

  moderation: {
    radar: '/moderation/radar',
    cases: '/moderation/cases',
    evidence: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/evidence`,
    evidenceFiles: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/evidence-files`,
    evidenceFileDownload: (fileId: string) => `/moderation/evidence-files/${encodeURIComponent(fileId)}/download`,
    evidencePackage: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/evidence-package`,
    decision: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/decision`,
    appeal: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/appeal`,
    appealDecision: (caseId: string) => `/moderation/cases/${encodeURIComponent(caseId)}/appeal/decision`,
  },

  knowledge: {
    documents: '/knowledge/documents',
    publish: (documentId: string) => `/knowledge/documents/${encodeURIComponent(documentId)}/publish`,
    assistantAnswer: '/assistant/answer',
  },
} as const

/**
 * Operations referenced in Phase 1 specification that do NOT have a direct 1:1 route
 * in backend/app/api.py. Documented explicitly rather than inventing paths.
 */
export const UNAVAILABLE_ENDPOINTS = {
  getPriceSeries:
    'Backend does not expose a historical time-series endpoint. Only GET /prices/fair-range (with up to 10 recent market_observations) exists.',
  createLot:
    'Backend does not expose POST /inventory/lots. Inventory lots are created automatically only when a buyer confirms a farmer sale via POST /transactions/{id}/confirm.',
  getLot:
    'Backend does not expose GET /inventory/lots/{lot_id}. Only GET /inventory/lots (collection) and GET /inventory/lots/{lot_id}/history exist.',
  rejectLot:
    'Backend has no separate reject endpoint; rejecting/disputing a pending transaction uses POST /transactions/{id}/confirm with { confirm: false, reason }.',
  getAlerts:
    'Backend has no generic /alerts endpoint; Radar screening alerts are at GET /moderation/radar and user notifications are at GET /notifications.',
} as const
