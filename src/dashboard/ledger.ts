export type Role = 'farmer' | 'buyer'
export type Trade = {
  id: string
  day: string
  partner: string
  partnerId: string
  crop: string
  status: string
  kg: string
  rate: string
  cost: string | null
  simulated?: boolean
  lot: string | null
  remaining: string | null
  declared: boolean
}
export type Purchase = { id: string; item: string; seller: string; amount: string; day: string }
export type Movement = { id: string; day: string; lot: string; kg: string; kind: string; rate: string | null }
export type Notice = { id: string; trade: string; read: boolean }
export type Book = { trades: Trade[]; purchases: Purchase[]; movements: Movement[]; notices: Notice[] }
export type Entry = {
  id: string
  day: string
  kind: 'purchase' | 'sale' | 'loss' | 'release'
  partner: string
  partnerId: string
  item: string
  kg?: string
  rate?: string
  amount: number | null
  profit: number | null
  lot: string | null
}

export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' }).format(new Date())
}

export function money(value: number | null) {
  return value === null ? '—' : '৳' + (value / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

// Multiply integer grams and paisa, rounding each line to the nearest paisa.
function scaled(value: string, places: number) {
  const [whole, part = ''] = value.split('.')
  return BigInt(whole + part.padEnd(places, '0').slice(0, places))
}
export function valueOfTrade(kg: string, rate: string) {
  return Number((scaled(kg, 3) * scaled(rate, 2) + 500n) / 1000n)
}

export function ledger(book: Book, role: Role) {
  const rows: Entry[] = []
  const lots = new Map<string, Trade>()
  for (const t of book.trades) {
    if (t.status !== 'confirmed') continue
    if (t.lot) lots.set(t.lot, t)
    const amount = valueOfTrade(t.kg, t.rate)
    rows.push({
      id: t.id,
      day: t.day,
      kind: role === 'buyer' ? 'purchase' : 'sale',
      item: t.crop,
      partner: t.partner,
      partnerId: t.partnerId,
      lot: t.lot,
      kg: t.kg,
      rate: t.rate,
      amount,
      profit: role === 'farmer' && t.cost !== null ? amount - valueOfTrade(t.kg, t.cost) : null,
    })
  }
  if (role === 'farmer') {
    for (const p of book.purchases)
      rows.push({
        id: p.id,
        day: p.day,
        kind: 'purchase',
        partner: p.seller,
        partnerId: p.seller,
        item: p.item,
        amount: Number(scaled(p.amount, 2)),
        profit: null,
        lot: null,
      })
  } else {
    for (const m of book.movements) {
      const t = lots.get(m.lot)
      if (!t) continue
      const loss = m.kind === 'loss'
      const amount = loss ? 0 : m.rate === null ? null : valueOfTrade(m.kg, m.rate)
      rows.push({
        id: m.id,
        day: m.day,
        kind: loss ? 'loss' : amount === null ? 'release' : 'sale',
        item: t.crop,
        partner: t.partner,
        partnerId: t.partnerId,
        lot: m.lot,
        kg: m.kg,
        rate: m.rate ?? undefined,
        amount,
        profit: amount === null ? null : amount - valueOfTrade(m.kg, t.rate),
      })
    }
  }
  return rows.sort((a, b) => b.day.localeCompare(a.day))
}

export function totals(rows: Entry[]) {
  let sales = 0,
    purchases = 0,
    profit = 0,
    missing = 0,
    priced = 0
  for (const r of rows) {
    if (r.kind === 'purchase') purchases += r.amount!
    else {
      if (r.kind === 'sale') sales += r.amount!
      if (r.profit === null) missing++
      else {
        profit += r.profit
        priced++
      }
    }
  }
  return { sales, purchases, profit: priced || !missing ? profit : null, missing }
}

export function group(rows: Entry[], by: (r: Entry) => string) {
  const groups = new Map<string, Entry[]>()
  for (const r of rows) {
    const key = by(r)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(r)
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({
      key,
      name: items[0].partner,
      ...totals(items),
    }))
}

export function csv(lines: (string | number | null)[][]) {
  return (
    '\uFEFF' +
    lines
      .map((line) =>
        line
          .map((value) => {
            const text = String(value ?? '')
            const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text
            return '"' + safe.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
