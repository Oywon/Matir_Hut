import { describe, it, expect } from 'vitest'
import { group, ledger, totals, valueOfTrade, csv } from './ledger'
import type { Book } from './ledger'

const trade = {
  id: 't',
  day: '2025-12-30',
  partner: 'A',
  partnerId: 'a',
  crop: 'onion',
  status: 'confirmed',
  kg: '10.000',
  rate: '42.00',
  cost: '30.50',
  lot: 'l',
  remaining: '5.000',
  declared: true,
}
const book: Book = {
  trades: [
    trade,
    { ...trade, id: 'pending', status: 'pending', lot: null },
    { ...trade, id: 'disputed', status: 'disputed', lot: null },
  ],
  purchases: [{ id: 'p', seller: 'A', day: '2025-12-29', item: 'seed', amount: '57.25' }],
  movements: [
    { id: '1', day: '2026-01-01', lot: 'l', kg: '3.000', kind: 'release', rate: '50.25' },
    { id: '2', day: '2026-01-02', lot: 'l', kg: '1.000', kind: 'loss', rate: null },
    { id: '3', day: '2026-02-05', lot: 'l', kg: '1.000', kind: 'release', rate: null },
  ],
  notices: [],
}
describe('Trade reports in paisa', () => {
  it('counts only confirmed sales and avoids deducting input purchases twice', () => {
    expect(totals(ledger(book, 'farmer'))).toEqual({
      sales: 42000,
      purchases: 5725,
      profit: 11500,
      missing: 0,
    })
    expect(valueOfTrade('0.125', '1.00')).toBe(13)
  })
  it('recognises resale and losses in the correct period, leaving unknown prices uncounted', () => {
    const rows = ledger(book, 'buyer')
    expect(group(rows, (r) => r.day.slice(0, 4)).map((r) => r.purchases)).toEqual([42000, 0])
    expect(totals(rows.filter((r) => r.day.startsWith('2026-01')))).toEqual({
      sales: 15075,
      purchases: 0,
      profit: -1725,
      missing: 0,
    })
    expect(totals(rows.filter((r) => r.day.startsWith('2026-02')))).toEqual({
      sales: 0,
      purchases: 0,
      profit: null,
      missing: 1,
    })
  })
  it('quotes cells and protects downloads from spreadsheet formulas', () => {
    expect(csv([['=external', 'a"b', -5]])).toContain(`"'=external","a""b","-5"`)
  })
})
