import { useState } from 'react'
import { Bell, PackageCheck, Repeat2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { getApiErrorMessage } from '../api/errorMessages'
import { AppShell } from '../layout/AppShell'
import { Reports } from './Reports'
import { today, valueOfTrade, money } from './ledger'
import type { Role, Trade } from './ledger'
import { useBook } from './useBook'
import type { Command } from './useBook'
import './Dashboard.css'

export function Dashboard() {
  const { user, showcaseRole, isLoading } = useAuth()
  const { t } = useTranslation()
  const role = showcaseRole ?? user?.role
  if (isLoading) return <main role="status">{t('common.loading')}</main>
  if (role !== 'buyer' && role !== 'farmer') return <Navigate to={user ? '/app' : '/login'} replace />
  return (
    <AppShell showSimulatedNotice={!!showcaseRole}>
      <Workspace key={user?.id ?? role} role={role} owner={user?.id} />
    </AppShell>
  )
}

const primary = 'button button-primary button-small'
const secondary = 'button button-outline button-small'
function Workspace({ role, owner }: { role: Role; owner?: string }) {
  const { t, i18n } = useTranslation()
  const tr = (bn: string, en: string) => (i18n.language.startsWith('bn') ? bn : en)
  const { user, startShowcase } = useAuth()
  const farmer = role === 'farmer'
  const demo = !owner
  const name = user?.name ?? t(farmer ? 'auth.demoFarmer' : 'auth.demoBuyer')
  const { query, buyers, action } = useBook(role, owner)
  const [panel, setPanel] = useState<'sell' | 'buy' | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [message, setMessage] = useState('')
  const book = query.data
  const options = demo ? [{ id: 'buyer', name: t('auth.demoBuyer') }] : (buyers.data ?? [])
  const trades = book?.trades ?? []
  const lots = trades.filter((s) => s.lot && s.status === 'confirmed')
  const waiting = trades.filter((s) => s.status === 'pending')
  const unread = book?.notices.filter((n) => !n.read) ?? []
  const index = new Map(trades.map((s) => [s.id, s]))
  const busy = action.isPending
  const kg = tr('পরিমাণ (কেজি)', 'Quantity (kg)')
  const rate = tr('বিক্রয় দর (৳/কেজি)', 'Price (BDT/kg)')
  const cost = tr('উৎপাদন খরচ (৳/কেজি)', 'Cost (BDT/kg)')
  const date = tr('তারিখ', 'Date')
  const save = tr('সংরক্ষণ করুন', 'Save')
  const account = name + (owner ? ' · ID ' + owner.slice(0, 8) : ' · ' + tr('নমুনা তথ্য', 'Sample data'))
  function run(command: Command, success: string) {
    if (busy) return
    setMessage('')
    action.mutate(command, {
      onSuccess: () => {
        setMessage(success)
        if (command.type === 'buy' || command.type === 'sell') setPanel(null)
      },
    })
  }
  function description(s: Trade) {
    return (
      <div>
        <strong>
          {s.crop === 'onion' ? tr('পেঁয়াজ', 'Onion') : s.crop} · {s.partner}
        </strong>{' '}
        <small>
          ID {s.partnerId.slice(0, 8)} · {s.day}
        </small>
        <span>
          {Number(s.kg)} kg × ৳{Number(s.rate)} = <b>{money(valueOfTrade(s.kg, s.rate))}</b>
        </span>
      </div>
    )
  }
  function input(name: string, label: string, value?: string, maxLength = 80) {
    return (
      <label>
        {label}
        <input required name={name} minLength={2} maxLength={maxLength} defaultValue={value} />
      </label>
    )
  }
  function number(name: string, label: string, value?: string, max?: string, optional = false) {
    return (
      <label>
        {label}
        <input
          required={!optional}
          name={name}
          type="number"
          inputMode="decimal"
          min={name === 'kg' ? '0.001' : name === 'cost' ? '0' : '0.01'}
          max={max ?? (name === 'kg' ? '999999999.999' : '9999999999.99')}
          step={name === 'kg' ? '0.001' : '0.01'}
          defaultValue={value}
        />
      </label>
    )
  }
  const status = (s: Trade) =>
    s.status === 'confirmed'
      ? tr('লট তৈরি হয়েছে', 'Lot created')
      : s.status === 'disputed'
        ? tr('আপত্তি এসেছে', 'Disputed')
        : tr('সময় শেষ', 'Expired')
  return (
    <main className="container book">
      <div className="book-head book-row no-print">
        <div>
          <span>{account}</span>
          <h1>
            {farmer
              ? tr('কৃষকের ড্যাশবোর্ড', 'Farmer dashboard')
              : tr('ক্রেতার ড্যাশবোর্ড', 'Buyer dashboard')}
          </h1>
        </div>
        <div className="book-actions">
          <a href="#report">{tr('রিপোর্ট দেখুন', 'View report')}</a>
          {demo && (
            <button
              className={secondary}
              disabled={busy}
              onClick={() => startShowcase(farmer ? 'buyer' : 'farmer')}
            >
              <Repeat2 size={16} />
              {farmer
                ? tr('ক্রেতা হিসেবে দেখুন', 'View as buyer')
                : tr('কৃষক হিসেবে দেখুন', 'View as farmer')}
            </button>
          )}
        </div>
      </div>
      {!demo && (
        <small className="no-print" role="note">
          {tr(
            'দুই পক্ষ নিশ্চিত করলে লট তৈরি হয়। উত্তর দেওয়ার সময় ৪৮ ঘণ্টা।',
            'Both parties must confirm to create a lot. Buyers have 48 hours to respond.',
          )}
        </small>
      )}
      {demo && (
        <div className="no-print">
          <b>{t(farmer ? 'auth.demoWelcome' : 'auth.buyerWelcome')}</b>{' '}
          {tr(
            'এই ব্রাউজারেই দুই ভূমিকায় নমুনা লেনদেন করতে পারবেন।',
            'Both demo roles share sample trades in this browser.',
          )}
        </div>
      )}
      {query.isPending && <p role="status">{t('common.loading')}</p>}
      {query.error && (
        <p role="alert">
          {getApiErrorMessage(query.error, { t })}{' '}
          <button className={secondary} onClick={() => query.refetch()}>
            {tr('আবার চেষ্টা', 'Retry')}
          </button>
        </p>
      )}
      {book && (
        <>
          <section className="book-panel no-print" id="inbox">
            <div className="book-row">
              <h2>
                <Bell size={20} /> {tr('নোটিফিকেশন', 'Notifications')} · {unread.length}
              </h2>
              <div className="book-actions">
                {!demo && (
                  <button className={secondary} onClick={() => query.refetch()}>
                    {tr('হালনাগাদ করুন', 'Refresh')}
                  </button>
                )}
                {farmer && (
                  <>
                    <button
                      className={secondary}
                      aria-expanded={panel === 'buy'}
                      onClick={() => setPanel(panel === 'buy' ? null : 'buy')}
                    >
                      {tr('কেনা যোগ করুন', 'Add purchase')}
                    </button>
                    <button
                      className={primary}
                      aria-expanded={panel === 'sell'}
                      onClick={() => {
                        setPanel(panel === 'sell' ? null : 'sell')
                        if (!demo) void buyers.refetch()
                      }}
                    >
                      {tr('নতুন বিক্রি', 'New sale')}
                    </button>
                  </>
                )}
              </div>
            </div>
            {farmer && panel && (
              <form
                key={panel}
                className="book-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  const data = new FormData(e.currentTarget)
                  const val = (field: string) => String(data.get(field) ?? '').trim()
                  if (panel === 'sell')
                    run(
                      {
                        type: 'sell',
                        data: {
                          buyer_id: val('buyer'),
                          crop: val('crop'),
                          quantity_kg: val('kg'),
                          price_per_kg: val('rate'),
                          district: val('district'),
                          upazila: val('upazila'),
                          sale_date: val('day'),
                          ...(val('cost') ? { cost_per_kg: val('cost') } : {}),
                        },
                      },
                      tr(
                        'ক্রেতাকে জানানো হয়েছে। ক্রেতা নিশ্চিত করলে লট তৈরি হবে।',
                        'Buyer notified. Their confirmation creates the lot.',
                      ),
                    )
                  else
                    run(
                      {
                        type: 'buy',
                        data: {
                          item: val('item'),
                          seller: val('seller'),
                          amount: val('amount'),
                          day: val('day'),
                        },
                      },
                      tr('কেনা যোগ হয়েছে।', 'Purchase saved.'),
                    )
                }}
              >
                {panel === 'sell' ? (
                  <>
                    <label>
                      {tr('ক্রেতা ও আইডি', 'Buyer and ID')}
                      <select name="buyer" required defaultValue={demo ? 'buyer' : ''}>
                        <option value="">{tr('ক্রেতা বাছুন', 'Select buyer')}</option>
                        {options.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} · {b.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                      {!options.length && (
                        <small>
                          {buyers.isFetching
                            ? t('common.loading')
                            : buyers.error
                              ? getApiErrorMessage(buyers.error, { t })
                              : tr('আগে ক্রেতার অ্যাকাউন্ট খুলুন।', 'Register a buyer first.')}
                        </small>
                      )}
                    </label>
                    {input('crop', tr('ফসল', 'Crop'), 'onion')}
                    {number('kg', kg, demo ? '50' : undefined)}
                    {number('rate', rate, demo ? '42' : undefined)}
                    {number(
                      'cost',
                      cost + tr(' · ঐচ্ছিক', ' · optional'),
                      demo ? '30' : undefined,
                      undefined,
                      true,
                    )}
                    {input('district', tr('জেলা', 'District'), demo ? 'Faridpur' : user?.district)}
                    {input('upazila', tr('উপজেলা', 'Upazila'), demo ? 'Sadar' : user?.upazila)}
                  </>
                ) : (
                  <>
                    {input('item', tr('কী কিনেছেন', 'Item'))}
                    {input('seller', tr('বিক্রেতা', 'Seller'), undefined, 120)}
                    {number('amount', tr('মোট টাকা', 'Amount (BDT)'))}
                  </>
                )}
                <label>
                  {date}
                  <input type="date" name="day" required max={today()} defaultValue={today()} />
                </label>
                <button className={primary} disabled={busy}>
                  {panel === 'sell' ? tr('বিক্রি নিশ্চিত করুন', 'Confirm sale') : save}
                </button>
              </form>
            )}
            {!waiting.length && !unread.length && (
              <small>{tr('নতুন কোনো অনুরোধ নেই।', 'No new requests.')}</small>
            )}
            {unread.map((n) => {
              const s = index.get(n.trade)
              return (
                s &&
                s.status !== 'pending' && (
                  <div className="book-row book-entry" key={n.id}>
                    {description(s)}
                    <strong>
                      {status(s)} {s.lot}
                    </strong>
                    <button
                      className={secondary}
                      disabled={busy}
                      onClick={() => run({ type: 'read', id: n.id }, '')}
                    >
                      {tr('পড়েছি', 'Mark read')}
                    </button>
                  </div>
                )
              )
            })}
            {waiting.map((s) => (
              <div key={s.id} className="book-row book-entry">
                {description(s)}
                {farmer ? (
                  <b>{tr('ক্রেতার সম্মতির অপেক্ষায়', 'Awaiting buyer')}</b>
                ) : (
                  <div className="book-actions">
                    <button
                      className={primary}
                      disabled={busy}
                      onClick={() =>
                        run(
                          { type: 'confirm', id: s.id, confirm: true },
                          tr(
                            'ক্রয় নিশ্চিত হয়েছে। নতুন লট নিচে দেখুন।',
                            'Purchase confirmed. See the new lot below.',
                          ),
                        )
                      }
                    >
                      {tr('ক্রয় নিশ্চিত করুন', 'Confirm purchase')}
                    </button>
                    <button
                      className={secondary}
                      disabled={busy}
                      onClick={() => {
                        const reason = window.prompt(tr('আপত্তির কারণ লিখুন', 'Reason for dispute'))?.trim()
                        if (reason)
                          run(
                            { type: 'confirm', id: s.id, confirm: false, reason },
                            tr('আপত্তি পাঠানো হয়েছে।', 'Dispute sent.'),
                          )
                      }}
                    >
                      {tr('আপত্তি', 'Dispute')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
          {action.error && (
            <p role="alert" className="book-warn">
              {getApiErrorMessage(action.error, { t })}
            </p>
          )}
          {message && (
            <p className="book-success no-print" role="status">
              {message}
            </p>
          )}
          <section className="book-panel no-print">
            <h2>
              <PackageCheck size={21} /> {tr('নিশ্চিত লট', 'Confirmed lots')} · {lots.length}
            </h2>
            {!lots.length && (
              <small>
                {tr('ক্রেতা নিশ্চিত করলে এখানে লট দেখা যাবে।', 'Lots appear after buyer confirmation.')}
              </small>
            )}
            {lots.slice(0, showAll ? undefined : 3).map((s) => (
              <details key={s.id} className="book-lot">
                <summary>
                  <span>
                    {s.crop === 'onion' ? tr('পেঁয়াজ', 'Onion') : s.crop} · {s.partner} · {s.day} ·{' '}
                    <b>{money(valueOfTrade(s.kg, s.rate))}</b>
                  </span>
                  <small>
                    {tr('লট', 'Lot')} {s.lot} ·{' '}
                    {farmer
                      ? cost + ' ' + (s.cost ?? '—')
                      : tr('মজুত ', 'Stock ') + Number(s.remaining) + ' kg'}
                  </small>
                </summary>
                {description(s)}
                {(farmer || Number(s.remaining) > 0) && (
                  <form
                    className="book-form"
                    key={String(s.declared) + s.remaining + s.cost}
                    onSubmit={(e) => {
                      e.preventDefault()
                      const data = new FormData(e.currentTarget)
                      const val = (field: string) => String(data.get(field) ?? '').trim()
                      if (farmer)
                        run(
                          { type: 'cost', id: s.id, cost: val('cost') },
                          tr('খরচ সংরক্ষিত হয়েছে।', 'Cost saved.'),
                        )
                      else if (!s.declared)
                        run(
                          { type: 'declare', lot: s.lot!, location: val('location'), day: val('day') },
                          tr('এখন পুনর্বিক্রির দর লিখুন।', 'Enter resale price now.'),
                        )
                      else
                        run(
                          { type: 'resale', lot: s.lot!, kg: val('kg'), rate: val('rate') },
                          tr('পুনর্বিক্রি সংরক্ষিত হয়েছে।', 'Resale recorded.'),
                        )
                    }}
                  >
                    {farmer ? (
                      number('cost', cost, s.cost ?? undefined)
                    ) : s.declared ? (
                      <>
                        {number('kg', kg, undefined, s.remaining!)}
                        {number('rate', rate)}
                      </>
                    ) : (
                      <>
                        {input('location', tr('মজুতের স্থান', 'Storage location'), undefined, 160)}
                        <label>
                          {tr('সম্ভাব্য বিক্রির তারিখ', 'Expected release date')}
                          <input required name="day" type="date" min={today()} defaultValue={today()} />
                        </label>
                      </>
                    )}
                    <button disabled={busy} className={primary}>
                      {farmer
                        ? save
                        : s.declared
                          ? tr('পুনর্বিক্রি যোগ করুন', 'Record resale')
                          : tr('পুনর্বিক্রির জন্য ঘোষণা করুন', 'Declare for resale')}
                    </button>
                  </form>
                )}
              </details>
            ))}
            {lots.length > 3 && (
              <button className={secondary} onClick={() => setShowAll(!showAll)}>
                {showAll ? tr('কম দেখুন', 'Show less') : tr('সব লট দেখুন', 'Show all lots')}
              </button>
            )}
          </section>
          <Reports book={book} role={role} tr={tr} owner={account} />
        </>
      )}
    </main>
  )
}
