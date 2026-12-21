import { today } from './ledger'
import type { Book, Role, Trade, Purchase } from './ledger'
import type { SaleCreatePayload } from '../api/types'

const key = 'matir-hut:trade-preview-v1'
type Sample = Book & { replies: string[] }
let memory: Sample | undefined

function seed(): Sample {
  const book: Sample = { trades: [], purchases: [], movements: [], notices: [], replies: [] }
  const day = today()
  for (let i = 0; i < 30; i++) {
    const d = new Date(day)
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - i)
    const date = i === 0 ? day : d.toISOString().slice(0, 10)
    const rate = 35 + ((7 * i + 5) % 13)
    const kg = 90 + ((i * 47 + 30) % 200)
    const lot = 'L-' + (100 + i)
    const seller = i % 3 === 1 ? 'Karim' : i % 3 === 2 ? 'Asha' : 'Demo farmer'
    book.trades.push({
      id: 'S-' + (100 + i),
      day: date,
      partner: seller,
      partnerId: seller,
      crop: 'onion',
      status: 'confirmed',
      kg: String(kg),
      rate: String(rate),
      cost: String(29 + (i % 5)),
      lot,
      remaining: i ? '0' : '25',
      declared: true,
    })
    book.movements.push({
      id: 'R-' + i,
      day: date,
      lot,
      kg: String(i ? kg : kg - 25),
      rate: String(rate + 3 + (i % 7)),
      kind: 'release',
    })
    if (i % 3 === 0)
      book.purchases.push({
        id: 'I-' + i,
        day: date,
        item: 'Seeds',
        seller: 'Green Agro',
        amount: String(800 + i * 12),
      })
  }
  return book
}

function read(): Sample {
  try {
    const saved = localStorage.getItem(key)
    if (saved) return JSON.parse(saved)
  } catch {
    /* Storage may be unavailable. */
  }
  return structuredClone(memory ?? seed())
}

export function demoBook(role: Role): Book {
  const b = read()
  if (role === 'buyer')
    return {
      trades: b.trades.map((t) => ({ ...t, cost: null })),
      movements: b.movements,
      purchases: [],
      notices: b.trades
        .filter((t) => t.status === 'pending')
        .map((t) => ({ id: t.id, trade: t.id, read: false })),
    }
  return {
    trades: b.trades
      .filter((t) => t.partnerId === 'Demo farmer')
      .map((t) => ({ ...t, partner: 'Demo buyer', partnerId: 'buyer' })),
    movements: [],
    purchases: b.purchases,
    notices: b.replies.map((id) => ({ id, trade: id, read: false })),
  }
}

export type Action =
  | { type: 'sell'; data: SaleCreatePayload }
  | { type: 'buy'; data: Omit<Purchase, 'id'> }
  | { type: 'cost'; id: string; cost: string }
  | { type: 'confirm'; id: string; confirm: boolean; reason?: string }
  | { type: 'read'; id: string }
  | { type: 'resale'; lot: string; kg: string; rate: string }

export async function changeDemo(action: Action, role: Role) {
  function update() {
    const book = read()
    const id = crypto.randomUUID()
    if (role === 'farmer' && action.type === 'sell') {
      const p = action.data
      const trade: Trade = {
        id,
        partnerId: 'Demo farmer',
        partner: 'Demo farmer',
        day: p.sale_date,
        crop: p.crop || 'onion',
        kg: p.quantity_kg,
        rate: p.price_per_kg,
        cost: p.cost_per_kg ?? null,
        status: 'pending',
        remaining: null,
        lot: null,
        declared: false,
      }
      book.trades.unshift(trade)
    } else if (role === 'farmer' && action.type === 'buy') {
      book.purchases.push({ ...action.data, id })
    } else if (role === 'farmer' && action.type === 'cost') {
      const t = book.trades.find((t) => t.id === action.id && t.partnerId === 'Demo farmer')
      if (!t) throw Error()
      t.cost = action.cost
    } else if (role === 'farmer' && action.type === 'read') {
      book.replies = book.replies.filter((v) => v !== action.id)
    } else if (role === 'buyer' && action.type === 'confirm') {
      const t = book.trades.find((t) => t.id === action.id && t.status === 'pending')
      if (!t) throw Error()
      t.status = action.confirm ? 'confirmed' : 'disputed'
      if (action.confirm) {
        t.lot = 'L-' + id.slice(0, 8)
        t.remaining = t.kg
        t.declared = true
      }
      book.replies.unshift(t.id)
    } else if (role === 'buyer' && action.type === 'resale') {
      const t = book.trades.find((t) => t.lot === action.lot && t.status === 'confirmed')
      const remaining = Math.round(Number(t?.remaining) * 1000) - Math.round(Number(action.kg) * 1000)
      if (!t || remaining < 0 || !(Number(action.kg) > 0 && Number(action.rate) > 0)) throw Error()
      t.remaining = String(remaining / 1000)
      book.movements.unshift({
        id,
        day: today(),
        kind: 'release',
        lot: action.lot,
        kg: action.kg,
        rate: action.rate,
      })
    } else throw Error()
    memory = book
    try {
      localStorage.setItem(key, JSON.stringify(book))
    } catch {
      /* Keep in memory. */
    }
    window.dispatchEvent(new Event('demo-trades'))
  }
  if (navigator.locks) await navigator.locks.request(key, update)
  else update()
}
