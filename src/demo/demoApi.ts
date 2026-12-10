type DemoRole = 'farmer' | 'buyer' | 'moderator' | 'authority' | 'admin'
type DemoUser = { id: string; name: string; phone: string; role: DemoRole }
type DemoTransaction = {
  id: string
  farmer_id: string
  buyer_id: string
  crop: string
  quantity_kg: string
  price_per_kg: string
  district: string
  upazila: string
  sale_date: string
  status: string
  created_at: string
}
type DemoLot = {
  id: string
  transaction_id: string
  crop: string
  original_quantity_kg: string
  remaining_quantity_kg: string
  purpose: string | null
  storage_location: string | null
  expected_release_date: string | null
}
type DemoNotification = { id: string; title: string; message: string; read_at: string | null }
type DemoState = { transactions: DemoTransaction[]; lots: DemoLot[]; notifications: DemoNotification[]; nextId: number }

const STATE_KEY = 'swachchhohat-demo-state-v1'
const USER_KEY = 'swachchhohat-demo-user-v1'
const TODAY = new Date().toISOString().slice(0, 10)
const now = () => new Date().toISOString()

export const DEMO_BD_REGIONS = [
  { district: 'Faridpur', upazila: 'Faridpur Sadar', label: 'ফরিদপুর সদর' },
  { district: 'Faridpur', upazila: 'Boalmari', label: 'বোয়ালমারী' },
  { district: 'Bogura', upazila: 'Shibganj', label: 'শিবগঞ্জ, বগুড়া' },
  { district: 'Cumilla', upazila: 'Debidwar', label: 'দেবিদ্বার, কুমিল্লা' },
  { district: 'Rangpur', upazila: 'Mithapukur', label: 'মিঠাপুকুর, রংপুর' },
  { district: 'Jashore', upazila: 'Monirampur', label: 'মনিরামপুর, যশোর' },
] as const

export const DEMO_CROPS = [
  { value: 'onion', label: 'পেঁয়াজ' },
  { value: 'potato', label: 'আলু' },
  { value: 'rice', label: 'ধান' },
  { value: 'tomato', label: 'টমেটো' },
  { value: 'jute', label: 'পাট' },
] as const

const CROP_PRICE_BDT: Record<string, { cost: number; market: number; marketName: string }> = {
  onion: { cost: 35, market: 44, marketName: 'স্থানীয় পেঁয়াজের ডেমো হাট' },
  potato: { cost: 23, market: 30, marketName: 'আলুর ডেমো আড়ত' },
  rice: { cost: 31, market: 38, marketName: 'ধানের ডেমো বাজার' },
  tomato: { cost: 25, market: 34, marketName: 'সবজি ডেমো বাজার' },
  jute: { cost: 42, market: 50, marketName: 'পাটের ডেমো হাট' },
}

export function getBangladeshDemoPrice(district: string, upazila: string, crop: string) {
  const regionIndex = Math.max(0, DEMO_BD_REGIONS.findIndex((item) => item.upazila === upazila && item.district === district))
  const base = CROP_PRICE_BDT[crop] ?? CROP_PRICE_BDT.onion
  const regionalAdjustment = regionIndex % 3
  const cost = base.cost + regionalAdjustment
  const center = base.market + regionalAdjustment
  const variation = Math.max(1, Math.round(center * 0.05))
  const updatedAt = now()
  return {
    crop, district, upazila, minimum: (center - variation).toFixed(2), maximum: (center + variation).toFixed(2),
    currency: 'BDT', unit: 'kg', methodology: 'ডেমো হিসাব: নমুনা উৎপাদন ব্যয় + কাল্পনিক মার্জিন। এটি বাস্তব/সরকারি বাজারদর নয়।',
    production_cost_per_kg: cost.toFixed(2),
    market_observations: [
      { market: `${upazila} ${base.marketName}`, price_per_kg: center.toFixed(2), source: 'সিমুলেটেড স্থানীয় বাজার নমুনা', simulated: true },
      { market: `${district} ডেমো আড়ত`, price_per_kg: (center + 2).toFixed(2), source: 'কাল্পনিক ডেমো পর্যবেক্ষণ', simulated: true },
    ],
    source_label: 'বাংলাদেশ পাইলট · সম্পূর্ণ সিমুলেটেড ডেমো ডেটা', simulated: true, updated_at: updatedAt,
  }
}

export const DEMO_USERS: Record<DemoRole, DemoUser> = {
  farmer: { id: 'demo-farmer-1', name: 'রহিমা বেগম · ডেমো কৃষক', phone: '+8801700000001', role: 'farmer' },
  buyer: { id: 'demo-buyer-1', name: 'পদ্মা এগ্রো ট্রেডার্স · ডেমো ক্রেতা', phone: '+8801700000002', role: 'buyer' },
  moderator: { id: 'demo-moderator-1', name: 'সাব্বির রহমান · ডেমো মডারেটর', phone: '+8801700000003', role: 'moderator' },
  authority: { id: 'demo-authority-1', name: 'উপজেলা কৃষি কর্মকর্তা · ডেমো', phone: '+8801700000004', role: 'authority' },
  admin: { id: 'demo-admin-1', name: 'সিস্টেম অ্যাডমিন · ডেমো', phone: '+8801700000005', role: 'admin' },
}

const makeInitialState = (): DemoState => ({
  nextId: 5,
  transactions: [
    { id: 'sim-tx-1001', farmer_id: DEMO_USERS.farmer.id, buyer_id: DEMO_USERS.buyer.id, crop: 'onion', quantity_kg: '420.000', price_per_kg: '42.00', district: 'Faridpur', upazila: 'Faridpur Sadar', sale_date: TODAY, status: 'pending', created_at: now() },
    { id: 'sim-tx-1002', farmer_id: DEMO_USERS.farmer.id, buyer_id: DEMO_USERS.buyer.id, crop: 'potato', quantity_kg: '300.000', price_per_kg: '29.50', district: 'Bogura', upazila: 'Shibganj', sale_date: TODAY, status: 'confirmed', created_at: now() },
    { id: 'sim-tx-1003', farmer_id: DEMO_USERS.farmer.id, buyer_id: DEMO_USERS.buyer.id, crop: 'rice', quantity_kg: '550.000', price_per_kg: '36.00', district: 'Cumilla', upazila: 'Debidwar', sale_date: TODAY, status: 'confirmed', created_at: now() },
    { id: 'sim-tx-1004', farmer_id: DEMO_USERS.farmer.id, buyer_id: DEMO_USERS.buyer.id, crop: 'onion', quantity_kg: '180.000', price_per_kg: '47.00', district: 'Faridpur', upazila: 'Boalmari', sale_date: TODAY, status: 'disputed', created_at: now() },
  ],
  lots: [
    { id: 'sim-lot-501', transaction_id: 'sim-tx-1002', crop: 'potato', original_quantity_kg: '300.000', remaining_quantity_kg: '240.000', purpose: 'storage', storage_location: 'শিবগঞ্জ কোল্ড স্টোরেজ · বগুড়া', expected_release_date: TODAY },
    { id: 'sim-lot-502', transaction_id: 'sim-tx-1003', crop: 'rice', original_quantity_kg: '550.000', remaining_quantity_kg: '550.000', purpose: null, storage_location: null, expected_release_date: null },
  ],
  notifications: [
    { id: 'sim-notice-1', title: 'ক্রেতার নিশ্চিতকরণ বাকি', message: 'ফরিদপুর সদরের ৪২০ কেজি পেঁয়াজের বিক্রির তথ্য ক্রেতার নিশ্চিতকরণের অপেক্ষায় আছে।', read_at: null },
    { id: 'sim-notice-2', title: 'মজুত ঘোষণা মনে করিয়ে দিচ্ছি', message: 'কুমিল্লার ধানের লটটির গুদাম ও সম্ভাব্য ছাড়ের তারিখ যোগ করুন।', read_at: null },
  ],
})

function getState(): DemoState {
  try {
    const stored = localStorage.getItem(STATE_KEY)
    if (stored) return JSON.parse(stored) as DemoState
  } catch {
    // Replace invalid browser storage with the bundled synthetic sample.
  }
  const state = makeInitialState()
  saveState(state)
  return state
}

function saveState(state: DemoState) {
  localStorage.setItem(STATE_KEY, JSON.stringify(state))
}

export function startDemo(role: DemoRole) {
  sessionStorage.setItem('demo_mode', 'true')
  sessionStorage.setItem(USER_KEY, JSON.stringify(DEMO_USERS[role]))
}

export function getDemoUser(): DemoUser {
  try {
    const saved = sessionStorage.getItem(USER_KEY)
    if (saved) return JSON.parse(saved) as DemoUser
  } catch {
    // Use the farmer account if a stale demo session cannot be read.
  }
  return DEMO_USERS.farmer
}

export function clearDemoSession() {
  sessionStorage.removeItem('demo_mode')
  sessionStorage.removeItem(USER_KEY)
}

export function resetDemoData() {
  localStorage.removeItem(STATE_KEY)
}

function jsonBody(init: RequestInit) {
  if (typeof init.body !== 'string') return {}
  try { return JSON.parse(init.body) as Record<string, unknown> } catch { return {} }
}

function newId(state: DemoState, prefix: string) {
  const id = `${prefix}-${state.nextId}`
  state.nextId += 1
  return id
}

function notification(state: DemoState, title: string, message: string) {
  state.notifications.unshift({ id: newId(state, 'sim-notice'), title, message, read_at: null })
}

/** Local-only mock API. Changes persist in this browser and never reach the backend. */
export async function demoApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  await new Promise((resolve) => window.setTimeout(resolve, 160))
  const url = new URL(path, window.location.origin)
  const route = url.pathname.replace(/^\/api\/v1/, '')
  const method = (init.method ?? 'GET').toUpperCase()
  const body = jsonBody(init)
  const user = getDemoUser()
  const state = getState()
  let result: unknown = { ok: true, simulated: true }

  if (route === '/users/me' && method === 'GET') result = user
  else if (route === '/auth/logout') result = { ok: true }
  else if (route === '/prices/fair-range') result = getBangladeshDemoPrice(
    url.searchParams.get('district') ?? 'Faridpur', url.searchParams.get('upazila') ?? 'Faridpur Sadar', url.searchParams.get('crop') ?? 'onion',
  )
  else if (route === '/buyers' && method === 'GET') result = [DEMO_USERS.buyer]
  else if (route === '/transactions' && method === 'GET') {
    result = state.transactions.filter((item) => user.role === 'farmer' ? item.farmer_id === user.id : user.role === 'buyer' ? item.buyer_id === user.id : true)
  } else if (route === '/transactions' && method === 'POST') {
    const transaction: DemoTransaction = {
      id: newId(state, 'sim-tx'), farmer_id: user.id, buyer_id: String(body.buyer_id ?? DEMO_USERS.buyer.id),
      crop: String(body.crop ?? 'onion'), quantity_kg: String(body.quantity_kg ?? '100'), price_per_kg: String(body.price_per_kg ?? '40'),
      district: String(body.district ?? 'Faridpur'), upazila: String(body.upazila ?? 'Faridpur Sadar'),
      sale_date: String(body.sale_date ?? TODAY), status: 'pending', created_at: now(),
    }
    state.transactions.unshift(transaction)
    notification(state, 'নতুন বিক্রির তথ্য', `${transaction.upazila}, ${transaction.district} থেকে ${transaction.quantity_kg} কেজি ${transaction.crop} নিশ্চিতকরণের অপেক্ষায়।`)
    result = transaction
  } else if (/^\/transactions\/[^/]+\/confirm$/.test(route) && method === 'POST') {
    const id = route.split('/')[2]
    const transaction = state.transactions.find((item) => item.id === id)
    if (!transaction) throw new Error('ডেমো লেনদেনটি পাওয়া যায়নি।')
    if (body.confirm === false) {
      transaction.status = 'disputed'
      notification(state, 'বিক্রিতে আপত্তি', `${transaction.upazila} এলাকার বিক্রির তথ্য আলোচনার জন্য চিহ্নিত হয়েছে।`)
      result = transaction
    } else {
      transaction.status = 'confirmed'
      let lot = state.lots.find((item) => item.transaction_id === id)
      if (!lot) {
        lot = { id: newId(state, 'sim-lot'), transaction_id: id, crop: transaction.crop, original_quantity_kg: transaction.quantity_kg, remaining_quantity_kg: transaction.quantity_kg, purpose: null, storage_location: null, expected_release_date: null }
        state.lots.unshift(lot)
      }
      notification(state, 'বিক্রি নিশ্চিত হয়েছে', `${transaction.crop} · ${transaction.quantity_kg} কেজির জন্য একটি ডেমো মজুত লট তৈরি হয়েছে।`)
      result = transaction
    }
  } else if (route === '/inventory/lots' && method === 'GET') {
    result = state.lots
  } else if (/^\/inventory\/lots\/[^/]+\/declaration$/.test(route) && method === 'POST') {
    const id = route.split('/')[3]
    const lot = state.lots.find((item) => item.id === id)
    if (!lot) throw new Error('ডেমো মজুত লটটি পাওয়া যায়নি।')
    lot.purpose = String(body.purpose ?? 'storage')
    lot.storage_location = String(body.storage_location ?? 'ডেমো গুদাম, বাংলাদেশ')
    lot.expected_release_date = String(body.expected_release_date ?? TODAY)
    notification(state, 'মজুত ঘোষণা সংরক্ষিত', `${lot.storage_location} · ${lot.crop} লটের তথ্য ডেমোতে আপডেট হয়েছে।`)
    result = lot
  } else if (/^\/inventory\/lots\/[^/]+\/movements$/.test(route) && method === 'POST') {
    const id = route.split('/')[3]
    const lot = state.lots.find((item) => item.id === id)
    const amount = Number(body.quantity_kg ?? 0)
    if (!lot || !Number.isFinite(amount) || amount <= 0 || amount > Number(lot.remaining_quantity_kg)) throw new Error('ছাড়ের পরিমাণ ডেমো মজুতের মধ্যে দিন।')
    lot.remaining_quantity_kg = (Number(lot.remaining_quantity_kg) - amount).toFixed(3)
    notification(state, 'মজুত ছাড় রেকর্ড হয়েছে', `${amount.toLocaleString('bn-BD')} কেজি ${lot.crop} ছাড়ের পর ${lot.remaining_quantity_kg} কেজি অবশিষ্ট।`)
    result = { lot, remaining_quantity_kg: lot.remaining_quantity_kg }
  } else if (route === '/notifications' && method === 'GET') result = state.notifications
  else if (/^\/notifications\/[^/]+\/read$/.test(route) && method === 'POST') {
    const item = state.notifications.find((entry) => entry.id === route.split('/')[2])
    if (item) item.read_at = now()
    result = item ?? { ok: true }
  } else if (route === '/public/market-summary') {
    result = {
      district: url.searchParams.get('district') ?? 'Faridpur', crop: url.searchParams.get('crop') ?? 'onion',
      privacy_threshold: 5, suppressed: false,
      groups: [
        { upazila: 'Faridpur Sadar', transaction_count_band: '10-19', average_price_per_kg: 40, total_quantity_band: '600-699 kg' },
        { upazila: 'Boalmari', transaction_count_band: '5-9', average_price_per_kg: 40, total_quantity_band: '300-399 kg' },
      ], contribution_method: 'Demo aggregates only; individual identities are not shown.',
      source: 'বাংলাদেশি পাইলট · সম্পূর্ণ কাল্পনিক ডেমো ডেটা',
    }
  } else if (route === '/moderation/radar') {
    result = { calibration_status: 'সিমুলেটেড পাইলট · মানব পর্যালোচনা আবশ্যক', flags: [
      { type: 'price_outlier', entity_id: 'sim-tx-1004', explanation: 'দামের পার্থক্য দেখা গেছে; পরিবহন, মান ও বাজারের সময় যাচাই করুন।' },
      { type: 'high_transaction_velocity', entity_id: 'sim-farmer-1', explanation: '২৪ ঘণ্টায় একাধিক বিক্রি; ফসল মৌসুমের প্রেক্ষাপট যাচাই করুন।' },
      { type: 'stock_release_review', entity_id: 'sim-lot-501', explanation: 'প্রত্যাশিত ছাড়ের তারিখ পার হয়েছে; গুদাম পরিস্থিতি যাচাই করুন।' },
    ] }
  } else if (route === '/moderation/cases') result = [
    { id: 'sim-case-101', title: 'ফরিদপুর · পেঁয়াজের ওজন যাচাই', status: 'open', summary: 'ক্রেতা ও কৃষকের ওজনের রসিদ মিলিয়ে দেখা প্রয়োজন।' },
    { id: 'sim-case-102', title: 'বগুড়া · মজুত ছাড়ের সময়', status: 'reviewing', summary: 'কোল্ড স্টোরেজ থেকে ছাড়ের তারিখ নিশ্চিত করা প্রয়োজন।' },
  ]
  else if (route.startsWith('/assistant/answer')) result = {
    answer: 'এটি একটি সিমুলেটেড সহায়ক উত্তর। বাস্তব সিদ্ধান্তের আগে কৃষি সম্প্রসারণ অধিদপ্তর (DAE) বা স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।',
    message: 'ডেমো উৎস থেকে উত্তর তৈরি হয়েছে।', citations: [{ title: 'বাংলাদেশ কৃষি ডেমো গাইড', source_label: 'সিমুলেটেড নমুনা', source_uri: 'demo://bangladesh-agriculture', excerpt: 'ফসলের মান, পরিবহন ব্যয়, সংরক্ষণ ও স্থানীয় বাজারের সময় বিবেচনায় নিন।', synthetic: true }],
  }
  else if (route.startsWith('/moderation/') || route.startsWith('/admin/') || route.startsWith('/knowledge/') || route.startsWith('/maintenance/')) result = { id: newId(state, 'sim-action'), status: 'simulated', simulated: true }

  saveState(state)
  return result as T
}
