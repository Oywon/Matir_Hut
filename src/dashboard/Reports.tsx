import { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { csv, group, ledger, today, totals, money } from './ledger'
import type { Book, Role } from './ledger'

export type Translate = (bn: string, en: string) => string

function Chart({
  title,
  labels,
  rows,
}: {
  title: string
  labels: string[]
  rows: { name: string; values: (number | null)[] }[]
}) {
  const max = rows.reduce((peak, r) => Math.max(peak, ...r.values.map((v) => Math.abs(v ?? 0))), 1)
  return (
    <section className="book-panel">
      <h3>{title}</h3>
      <div className="book-actions">
        {labels.map((name, i) => (
          <small key={name}>
            <i className={'series-' + i} />
            {name}
          </small>
        ))}
      </div>
      {!rows.length && <p>—</p>}
      {rows.map(({ name, values }, j) => (
        <div className="book-bars" key={j}>
          <span>{name}</span>
          <div>
            {values.map((value, i) => (
              <div className="book-line" key={i}>
                <span>
                  <i
                    className={value !== null && value < 0 ? 'negative' : 'series-' + i}
                    style={{ width: (Math.abs(value ?? 0) * 100) / max + '%' }}
                  />
                </span>
                <strong aria-label={labels[i] + ' ' + money(value)}>{money(value)}</strong>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

export function Reports({ book, role, tr, owner }: { book: Book; role: Role; tr: Translate; owner: string }) {
  const [annual, setAnnual] = useState(false)
  const [month, setMonth] = useState(today().slice(0, 7))
  const [year, setYear] = useState(today().slice(0, 4))
  const [expanded, setExpanded] = useState(false)
  const all = ledger(book, role)
  const period = annual ? year : month
  const rows = all.filter((r) => r.day.startsWith(period))
  const summary = totals(rows)
  const grouped = group(rows, (r) => (annual ? r.day.slice(0, 7) : r.day))
  const sales = tr('বিক্রি', 'Sales'),
    purchases = tr('কেনা', 'Purchases'),
    profit = tr('মোট লাভ', 'Gross profit')
  const labels = {
    sale: sales,
    purchase: purchases,
    loss: tr('ক্ষতি', 'Loss'),
    release: tr('দর নেই', 'Unpriced release'),
  }
  const years = Array.from(new Set([today().slice(0, 4), ...all.map((r) => r.day.slice(0, 4))]))
    .sort()
    .reverse()
  const annualData = group(
    all.filter((r) => r.kind === 'purchase'),
    (r) => r.day.slice(0, 4),
  )
  const byPartner = group(
    rows.filter((r) => r.kind === 'sale'),
    (r) => r.partnerId,
  )
  const unit = (value: number | null) => (value === null ? null : value / 100)
  const crop = (item: string) => (item === 'onion' ? tr('পেঁয়াজ', 'Onion') : item)
  function download() {
    const data = csv([
      [owner, period, 'BDT'],
      [purchases, sales, profit, tr('অসম্পূর্ণ', 'Unpriced')],
      [unit(summary.purchases), unit(summary.sales), unit(summary.profit), summary.missing],
      [],
      [
        'Date',
        'Type',
        'Item',
        'Partner / source',
        'Partner ID',
        'Lot',
        'kg',
        'BDT/kg',
        'Amount BDT',
        'Gross profit BDT',
      ],
      ...rows.map((r) => [
        r.day,
        labels[r.kind],
        crop(r.item),
        r.partner,
        r.partnerId,
        r.lot,
        r.kg ?? null,
        r.rate ?? null,
        unit(r.amount),
        unit(r.profit),
      ]),
    ])
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }))
    a.download = 'matir-hut-' + role + '-' + period + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <section className="book-report" id="report">
      <div className="book-row">
        <div>
          <h2>
            {tr('কেনাবেচার রিপোর্ট', 'Trade report')} · {period}
          </h2>
          <small>{owner}</small>
        </div>
        <div className="book-actions no-print">
          <select
            aria-label={tr('সময়কাল', 'Period')}
            value={annual ? 'year' : 'month'}
            onChange={(e) => setAnnual(e.target.value === 'year')}
          >
            <option value="month">{tr('মাস', 'Month')}</option>
            <option value="year">{tr('বছর', 'Year')}</option>
          </select>
          {annual ? (
            <select
              aria-label={tr('বছর বাছুন', 'Select year')}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          ) : (
            <input
              aria-label={tr('মাস বাছুন', 'Select month')}
              type="month"
              value={month}
              max={today().slice(0, 7)}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value)
              }}
            />
          )}
          <button className="button button-primary button-small" onClick={download}>
            <Download size={16} /> CSV
          </button>
          <button className="button button-outline button-small" onClick={() => window.print()}>
            <Printer size={16} /> {tr('প্রিন্ট', 'Print')}
          </button>
        </div>
      </div>
      <div className="book-metrics">
        {[purchases, sales, profit].map((name, i) => (
          <div key={name}>
            <span>
              {name}
              {i === 2 && summary.missing > 0 ? ' *' : ''}
            </span>
            <strong>{money([summary.purchases, summary.sales, summary.profit][i])}</strong>
          </div>
        ))}
      </div>
      <small>
        {role === 'farmer'
          ? tr(
              'লাভ = নিশ্চিত বিক্রি − বিক্রীত ফসলের উৎপাদন খরচ। আলাদা কেনাকাটা আবার কাটা হয় না।',
              'Profit deducts production cost for the quantity sold. Input purchases are tracked separately.',
            )
          : tr(
              'লাভ = পুনর্বিক্রি − বিক্রীত ও নষ্ট পণ্যের ক্রয়মূল্য।',
              'Profit deducts the cost of sold and lost stock from resale revenue.',
            )}
      </small>
      {summary.missing > 0 && (
        <p className="book-warn">
          * {summary.missing}{' '}
          {tr(
            'টি লেনদেনে খরচ বা দর নেই। এগুলোর লাভ বাদ রাখা হয়েছে।',
            'entries lack cost or price and are excluded from profit.',
          )}
        </p>
      )}
      {rows.length === 0 && (
        <p>{tr('এই সময়ে কোনো নিশ্চিত লেনদেন নেই।', 'No confirmed entries in this period.')}</p>
      )}
      <div className="book-grid">
        <Chart
          title={tr('কেনা ও বিক্রির তুলনা', 'Purchases vs sales')}
          labels={[purchases, sales]}
          rows={grouped.map((g) => ({ name: g.key, values: [g.purchases, g.sales] }))}
        />
        <Chart
          title={tr('লাভের ধারা', 'Profit over time')}
          labels={[profit]}
          rows={grouped.map((g) => ({ name: g.key, values: [g.profit] }))}
        />
        <Chart
          title={tr('বছরভিত্তিক কেনা · সব বছর', 'Purchases by year · all years')}
          labels={[purchases]}
          rows={annualData.map((g) => ({ name: g.key, values: [g.purchases] }))}
        />
        <Chart
          title={
            role === 'buyer'
              ? tr('মূল বিক্রেতা অনুযায়ী পুনর্বিক্রি', 'Resales by original seller')
              : tr('ক্রেতা অনুযায়ী বিক্রি', 'Sales by buyer')
          }
          labels={[sales]}
          rows={byPartner.map((g) => ({ name: g.name + ' · ' + g.key.slice(0, 8), values: [g.sales] }))}
        />
      </div>
      <section className="book-panel">
        <h3>
          {tr('লেনদেনের তালিকা', 'Ledger')} · {rows.length}
        </h3>
        {rows.map((r, i) => (
          <div
            key={r.kind + r.id}
            className={'book-row book-entry' + (!expanded && i >= 8 ? ' book-more' : '')}
          >
            <div>
              <b>
                {labels[r.kind]} · {crop(r.item)}
              </b>{' '}
              · {r.partner}
              <small>
                {r.day}
                {r.kg ? ' · ' + Number(r.kg) + ' kg' : ''}
                {r.rate ? ' × ৳' + Number(r.rate) : ''}
                {r.lot ? ' · ' + r.lot : ''}
              </small>
            </div>
            <div>
              <strong>{money(r.amount)}</strong>
              {r.kind !== 'purchase' && (
                <small>
                  {profit} {money(r.profit)}
                </small>
              )}
            </div>
          </div>
        ))}
        {rows.length > 8 && (
          <button
            className="button button-outline button-small no-print"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? tr('কম দেখুন', 'Show less') : tr('সব দেখুন', 'Show all')}
          </button>
        )}
      </section>
    </section>
  )
}
