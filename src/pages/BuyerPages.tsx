import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check, ClipboardCheck, PackageCheck, Wheat, X } from 'lucide-react'
import { apiRequest } from '../api/client'
import type { DeclarationPurpose, Lot } from '../api/types'
import { apiClient, useLotsQuery, useTransactionsQuery } from '../api/useApi'
import { AppShell } from '../layout/AppShell'
import { ParticipantTools } from '../Workspaces'
import { TransactionList } from './FarmerPages'
import { PlaceholderCard } from './PlaceholderCard'

const TODAY = new Date().toISOString().slice(0, 10)

function LotCard({
  lot,
  onDone,
  onError,
}: {
  lot: Lot
  onDone: () => Promise<void>
  onError: (message: string) => void
}) {
  const [amount, setAmount] = useState('')
  const [purpose, setPurpose] = useState<DeclarationPurpose>('storage')
  const [location, setLocation] = useState('')
  const [date, setDate] = useState('')

  async function declare(event: FormEvent) {
    event.preventDefault()
    try {
      await apiClient.declareStock(lot.id, {
        purpose,
        storage_location: location,
        expected_release_date: date,
      })
      onError('মজুতের ঘোষণা সংরক্ষিত হয়েছে।')
      await onDone()
    } catch (error) {
      onError(error instanceof Error ? error.message : 'ঘোষণা সংরক্ষণ করা যায়নি')
    }
  }

  async function release() {
    try {
      await apiClient.recordRelease(lot.id, { movement_type: 'release', quantity_kg: amount })
      setAmount('')
      onError('মজুত ছাড়ের তথ্য নথিভুক্ত হয়েছে।')
      await onDone()
    } catch (error) {
      onError(error instanceof Error ? error.message : 'মজুত ছাড় নথিভুক্ত করা যায়নি')
    }
  }

  return (
    <article className="lot-card">
      <div className="lot-top">
        <span className="crop-icon">
          <PackageCheck size={18} />
        </span>
        <div>
          <strong>যাচাইকৃত লট</strong>
          <small>
            {lot.id.slice(0, 8)}… · {lot.crop}
          </small>
        </div>
        <span className="lot-quantity">{Number(lot.remaining_quantity_kg).toLocaleString()} কেজি</span>
      </div>
      {!lot.purpose ? (
        <form className="declaration-form" onSubmit={declare}>
          <strong>মজুতের ঘোষণা প্রয়োজন</strong>
          <div className="form-row">
            <label>
              উদ্দেশ্য
              <select
                value={purpose}
                onChange={(event) => setPurpose(event.target.value as DeclarationPurpose)}
              >
                <option value="storage">সংরক্ষণ</option>
                <option value="resale">পুনর্বিক্রয়</option>
                <option value="wholesale">পাইকারি বিতরণ</option>
                <option value="processing">প্রক্রিয়াজাতকরণ</option>
                <option value="other">অন্যান্য</option>
              </select>
            </label>
            <label>
              প্রত্যাশিত ছাড়ের তারিখ
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
                min={TODAY}
              />
            </label>
          </div>
          <label>
            গুদামের অবস্থান
            <input
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              required
              minLength={2}
            />
          </label>
          <button className="button button-primary button-small">
            ঘোষণা সংরক্ষণ <ArrowRight size={14} />
          </button>
        </form>
      ) : (
        <div className="lot-declared">
          <span>
            <Check size={14} /> {lot.purpose} · {lot.storage_location}
          </span>
          <small>প্রত্যাশিত ছাড়: {lot.expected_release_date?.slice(0, 10)}</small>
          <div className="release-row">
            <input
              type="number"
              min="0.001"
              max={lot.remaining_quantity_kg}
              step="0.001"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="ছাড়ের পরিমাণ (কেজি)"
            />
            <button className="button button-outline button-small" disabled={!amount} onClick={release}>
              মজুত ছাড়
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

export function BuyerPendingPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const transactionsQuery = useTransactionsQuery()
  const [notice, setNotice] = useState('')
  const [disputeTargetId, setDisputeTargetId] = useState<string | null>(null)
  const [disputeReason, setDisputeReason] = useState('')

  const transactions = transactionsQuery.data ?? []
  const pendingTransactions = transactions.filter((item) => item.status === 'pending')

  async function confirmSale(id: string) {
    try {
      await apiClient.confirmLot(id)
      setNotice('লেনদেন নিশ্চিত হয়েছে এবং যাচাইকৃত লট তৈরি হয়েছে।')
      await queryClient.invalidateQueries()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'অনুরোধ ব্যর্থ হয়েছে')
    }
  }

  async function submitDispute(event: FormEvent) {
    event.preventDefault()
    if (!disputeTargetId || !disputeReason.trim()) return
    try {
      await apiClient.disputeLot(disputeTargetId, disputeReason.trim())
      setDisputeTargetId(null)
      setDisputeReason('')
      setNotice('বিরোধের তথ্য জমা হয়েছে।')
      await queryClient.invalidateQueries()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'অনুরোধ ব্যর্থ হয়েছে')
    }
  }

  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerPending.eyebrow')}</span>
            <h1>{t('pages.buyerPending.title')}</h1>
            <p>{t('pages.buyerPending.subtitle')}</p>
          </div>
        </div>

        {notice && (
          <div className="notice-banner" role="status">
            <Check size={17} />
            {notice}
            <button onClick={() => setNotice('')} aria-label={t('common.dismiss')}>
              <X size={16} />
            </button>
          </div>
        )}

        <div className="buyer-sections">
          <section className="content-card">
            <div className="card-title-row">
              <div>
                <h2>ক্রেতার নিশ্চিতকরণ</h2>
                <p>তথ্য যাচাই করে নিশ্চিত করুন অথবা কারণসহ বিরোধ জানান।</p>
              </div>
              <span className="card-title-icon">
                <ClipboardCheck size={19} />
              </span>
            </div>

            {transactionsQuery.isPending ? (
              <p>{t('common.loading')}</p>
            ) : transactionsQuery.isError ? (
              <div className="inline-warning" role="alert">
                {transactionsQuery.error instanceof Error ? transactionsQuery.error.message : t('common.errorTitle')}
              </div>
            ) : (
              <div className="confirm-list">
                {pendingTransactions.map((item) => (
                  <div className="confirm-card" key={item.id}>
                    <div className="confirm-info">
                      <span className="crop-icon">
                        <Wheat size={19} />
                      </span>
                      <div>
                        <strong>
                          {Number(item.quantity_kg).toLocaleString()} কেজি{' '}
                          {item.crop === 'onion' ? 'পেঁয়াজ' : item.crop}
                        </strong>
                        <small>
                          ৳{Number(item.price_per_kg).toFixed(2)}/কেজি · {item.upazila}, {item.district}
                        </small>
                      </div>
                    </div>
                    <div className="confirm-actions">
                      <button
                        className="button button-outline button-small"
                        onClick={() => {
                          setDisputeTargetId(item.id)
                          setDisputeReason('')
                        }}
                      >
                        বিরোধ জানান
                      </button>
                      <button
                        className="button button-primary button-small"
                        onClick={() => void confirmSale(item.id)}
                      >
                        <Check size={15} /> নিশ্চিত করুন
                      </button>
                    </div>
                  </div>
                ))}
                {!pendingTransactions.length && (
                  <p className="empty-note">নতুন কোনো নিশ্চিতকরণের অনুরোধ নেই।</p>
                )}
              </div>
            )}

            {disputeTargetId && (
              <form className="declaration-form" onSubmit={submitDispute}>
                <strong>বিরোধের কারণ লিখুন (ID: {disputeTargetId.slice(0, 8)}…)</strong>
                <input
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="বিরোধের স্পষ্ট কারণ"
                  required
                  minLength={3}
                />
                <div className="confirm-actions">
                  <button type="submit" className="button button-primary button-small">
                    বিরোধ জমা দিন
                  </button>
                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => setDisputeTargetId(null)}
                  >
                    বাতিল
                  </button>
                </div>
              </form>
            )}
          </section>

          <TransactionList transactions={transactions} />
        </div>
      </main>
    </AppShell>
  )
}

export function BuyerLotsPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const lotsQuery = useLotsQuery()
  const [notice, setNotice] = useState('')

  const reload = async () => {
    await queryClient.invalidateQueries()
  }

  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerLots.eyebrow')}</span>
            <h1>{t('pages.buyerLots.title')}</h1>
            <p>{t('pages.buyerLots.subtitle')}</p>
          </div>
        </div>

        {notice && (
          <div className="notice-banner" role="status">
            <Check size={17} />
            {notice}
            <button onClick={() => setNotice('')} aria-label={t('common.dismiss')}>
              <X size={16} />
            </button>
          </div>
        )}

        <section className="content-card">
          <div className="card-title-row">
            <div>
              <h2>মজুত ও লট</h2>
              <p>মজুতের পরিবর্তনগুলো যাচাইযোগ্যভাবে নথিভুক্ত হয়।</p>
            </div>
            <span className="card-title-icon">
              <PackageCheck size={19} />
            </span>
          </div>
          {lotsQuery.isPending ? (
            <p>{t('common.loading')}</p>
          ) : lotsQuery.isError ? (
            <div className="inline-warning" role="alert">
              {lotsQuery.error instanceof Error ? lotsQuery.error.message : t('common.errorTitle')}
            </div>
          ) : !lotsQuery.data.length ? (
            <p className="empty-note">ক্রেতা নিশ্চিত করলে এখানে লট দেখা যাবে।</p>
          ) : (
            <div className="lot-list">
              {lotsQuery.data.map((lot) => (
                <LotCard key={lot.id} lot={lot} onDone={reload} onError={setNotice} />
              ))}
            </div>
          )}
        </section>
      </main>
    </AppShell>
  )
}

export function BuyerAppealsPage() {
  const { t } = useTranslation()
  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerAppeals.eyebrow')}</span>
            <h1>{t('pages.buyerAppeals.title')}</h1>
            <p>{t('pages.buyerAppeals.subtitle')}</p>
          </div>
        </div>

        <div className="buyer-sections">
          <ParticipantTools api={apiRequest} />
          <PlaceholderCard
            title={t('pages.buyerAppeals.placeholderTitle')}
            description={t('pages.buyerAppeals.placeholderBody')}
          />
        </div>
      </main>
    </AppShell>
  )
}
