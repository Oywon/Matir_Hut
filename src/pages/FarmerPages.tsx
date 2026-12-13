import { useState } from 'react'
import { PriceProof } from './marketIntelligence/PriceProof'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  MapPin,
  ShieldCheck,
  TrendingUp,
  Wheat,
  X,
} from 'lucide-react'
import { apiRequest } from '../api/client'
import type { BuyerOption, Transaction } from '../api/types'
import { apiClient, useFairPriceQuery, useTransactionsQuery } from '../api/useApi'
import { AppShell } from '../layout/AppShell'
import { ParticipantTools, PublicTools } from '../Workspaces'
import { PlaceholderCard } from './PlaceholderCard'

const TODAY = new Date().toISOString().slice(0, 10)

export function TransactionList({ transactions }: { transactions: Transaction[] }) {
  const statusLabel: Record<string, string> = {
    pending: 'অপেক্ষমাণ',
    confirmed: 'নিশ্চিত',
    disputed: 'বিরোধপূর্ণ',
    unconfirmed: 'অনিশ্চিত',
  }
  return (
    <section className="content-card transaction-card">
      <div className="card-title-row">
        <div>
          <h2>সাম্প্রতিক লেনদেন</h2>
          <p>আপনার জমা দেওয়া ও পাওয়া লেনদেন</p>
        </div>
        <span className="card-title-icon">
          <ClipboardCheck size={19} />
        </span>
      </div>
      {!transactions.length ? (
        <p className="empty-note">এখনো কোনো লেনদেন নেই।</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ফসল / তারিখ</th>
                <th>পরিমাণ</th>
                <th>দাম / কেজি</th>
                <th>অবস্থা</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.crop === 'onion' ? 'পেঁয়াজ' : item.crop}</strong>
                    <small>{item.sale_date.slice(0, 10)}</small>
                  </td>
                  <td>{Number(item.quantity_kg).toLocaleString()} কেজি</td>
                  <td>৳{Number(item.price_per_kg).toFixed(2)}</td>
                  <td>
                    <span className={`status-pill status-${item.status}`}>
                      {statusLabel[item.status] ?? item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function FarmerPricePage() {
  const { t } = useTranslation()
  const [upazila, setUpazila] = useState('Faridpur Sadar')
  const price = useFairPriceQuery({ district: 'Faridpur', upazila, crop: 'onion' })

  return (
    <AppShell>
      <main className="container market-main">
        <div className="page-kicker">
          <span className="eyebrow plain">{t('pages.farmerPrice.kicker')}</span>
          <span className="fresh-dot" />
        </div>
        <div className="market-heading">
          <div>
            <h1>{t('pages.farmerPrice.title')}</h1>
            <p>{t('pages.farmerPrice.subtitle')}</p>
          </div>
          <label className="location-select">
            <MapPin size={16} />
            <select aria-label={t('build.marketLocation')} value={upazila} onChange={(event) => setUpazila(event.target.value)}>
              <option>Faridpur Sadar</option>
              <option>Boalmari</option>
              <option>Nagarkanda</option>
            </select>
            <ChevronDown size={15} />
          </label>
        </div>

        {price.isPending && <div className="state-card">{t('common.loading')}</div>}
        {price.isError && (
          <div className="state-card error-state" role="alert">
            <CircleHelp size={22} />
            <div>
              <strong>{t('pages.farmerPrice.errorTitle')}</strong>
              <p>
                {price.error instanceof Error ? price.error.message : t('common.errorTitle')}.{' '}
                {t('pages.farmerPrice.errorHint')}
              </p>
            </div>
          </div>
        )}
        {price.data && (
          <>
            {price.data.simulated && (
              <div className="simulation-banner">
                <span>{t('pages.farmerPrice.demoBannerTitle')}</span> {t('pages.farmerPrice.demoBannerBody')}
              </div>
            )}
            <section className="price-feature">
              <div className="price-feature-top">
                <span className="metric-label">ন্যায্য দামের হিসাব · প্রতি কেজি</span>
                <span className="metric-date">
                  <MapPin size={13} /> {price.data.upazila}, {price.data.district}
                </span>
              </div>
              <div className="price-range">
                <span>৳{Number(price.data.minimum).toFixed(2)}</span>
                <i>—</i>
                <span>৳{Number(price.data.maximum).toFixed(2)}</span>
              </div>
              <p className="price-method">{price.data.methodology}</p>
              <div className="price-feature-foot">
                <span>
                  <ShieldCheck size={15} /> ব্যাখ্যাযোগ্য হিসাব
                </span>
                <span>উৎস: {price.data.source_label}</span>
              </div>
            </section>

            <div className="market-grid">
              <section className="content-card">
                <div className="card-title-row">
                  <div>
                    <h2>স্থানীয় বাজার পর্যবেক্ষণ</h2>
                    <p>সাম্প্রতিক জমাকৃত তথ্য</p>
                  </div>
                  <TrendingUp size={19} />
                </div>
                {price.data.market_observations.length ? (
                  <div className="observation-list">
                    {price.data.market_observations.map((item, index) => (
                      <div className="observation" key={`${item.market}-${index}`}>
                        <span className="market-avatar">
                          <MapPin size={16} />
                        </span>
                        <span className="observation-name">
                          <strong>{item.market}</strong>
                          <small>
                            {item.source}
                            {item.simulated ? ' · সিমুলেটেড' : ''}
                          </small>
                        </span>
                        <b>
                          ৳{Number(item.price_per_kg).toFixed(2)}
                          <small>/ কেজি</small>
                        </b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty-note">এই এলাকার জন্য এখনো কোনো বাজার পর্যবেক্ষণ নেই।</p>
                )}
              </section>
              <section className="content-card methodology-card">
                <span className="method-icon">
                  <CircleHelp size={20} />
                </span>
                <h2>হিসাবটি কীভাবে হয়?</h2>
                <p>{price.data.methodology}</p>
                <div className="cost-line">
                  <span>নিবন্ধিত উৎপাদন ব্যয়</span>
                  <strong>৳{Number(price.data.production_cost_per_kg).toFixed(2)}/কেজি</strong>
                </div>
                <div className="notice-note">
                  দাম বাজার পর্যবেক্ষণ, তথ্যের মান এবং কনফিগার করা পরামিতির ওপর নির্ভরশীল। পদ্ধতিটি অর্থনৈতিকভাবে যাচাইকৃত পূর্বাভাস নয়।
                </div>
              </section>
            </div>
          </>
        )}
        {price.data && <PriceProof key={price.data.upazila} price={price.data} />}
        <PublicTools api={apiRequest} />
        <Link className="back-link" to="/">
          <ArrowDownRight size={15} /> {t('common.backHome')}
        </Link>
      </main>
    </AppShell>
  )
}

export function FarmerSalePage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState('')
  const buyersQuery = useQuery<BuyerOption[]>({ queryKey: ['buyers'], queryFn: apiClient.getBuyers })
  const transactionsQuery = useTransactionsQuery()

  const mutation = useMutation({
    mutationFn: (values: Record<string, string>) =>
      apiClient.createTransaction({
        buyer_id: values.buyer_id ?? '',
        crop: 'onion',
        quantity_kg: values.quantity_kg ?? '0',
        price_per_kg: values.price_per_kg ?? '0',
        district: values.district ?? 'Faridpur',
        upazila: values.upazila ?? 'Faridpur Sadar',
        sale_date: values.sale_date ?? TODAY,
      }),
    onSuccess: async () => {
      setNotice('বিক্রির তথ্য জমা হয়েছে। ক্রেতার নিশ্চিতকরণের অপেক্ষায় আছে।')
      await queryClient.invalidateQueries({ queryKey: ['transactions'] })
    },
    onError: (error) => setNotice(error instanceof Error ? error.message : 'লেনদেন জমা দেওয়া যায়নি'),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
    mutation.mutate(values)
    event.currentTarget.reset()
  }

  const buyers = buyersQuery.data ?? []

  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.farmerSale.eyebrow')}</span>
            <h1>{t('pages.farmerSale.title')}</h1>
            <p>{t('pages.farmerSale.subtitle')}</p>
          </div>
          <Link to="/farmer/price" className="button button-outline">
            {t('nav.farmerPrice')}
          </Link>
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

        <div className="workspace-grid">
          <section className="content-card">
            <div className="card-title-row">
              <div>
                <h2>বিক্রির তথ্য জমা দিন</h2>
                <p>ক্রেতা নিশ্চিত না করা পর্যন্ত এটি যাচাইকৃত নয়।</p>
              </div>
              <span className="card-title-icon">
                <Wheat size={19} />
              </span>
            </div>
            {buyersQuery.isError && (
              <div className="inline-warning" role="alert">
                {buyersQuery.error instanceof Error ? buyersQuery.error.message : t('common.errorTitle')}
              </div>
            )}
            {!buyersQuery.isPending && !buyers.length && (
              <div className="inline-warning">এখনো কোনো ক্রেতা অ্যাকাউন্ট নেই। ক্রেতাকে আগে নিবন্ধন করতে বলুন।</div>
            )}
            <form className="form-stack compact-form" onSubmit={submit}>
              <label>
                ক্রেতা
                <select name="buyer_id" required defaultValue="">
                  <option value="" disabled>
                    ক্রেতা নির্বাচন করুন
                  </option>
                  {buyers.map((buyer) => (
                    <option value={buyer.id} key={buyer.id}>
                      {buyer.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-row">
                <label>
                  পরিমাণ (কেজি)
                  <input name="quantity_kg" type="number" step="0.001" min="0.001" required />
                </label>
                <label>
                  দাম / কেজি (৳)
                  <input name="price_per_kg" type="number" step="0.01" min="0.01" required />
                </label>
              </div>
              <div className="form-row">
                <label>
                  জেলা
                  <input name="district" defaultValue="Faridpur" required />
                </label>
                <label>
                  উপজেলা
                  <input name="upazila" defaultValue="Faridpur Sadar" required />
                </label>
              </div>
              <label>
                বিক্রির তারিখ
                <input name="sale_date" type="date" defaultValue={TODAY} required />
              </label>
              <button className="button button-primary button-full" disabled={!buyers.length || mutation.isPending}>
                লেনদেন জমা দিন <ArrowRight size={16} />
              </button>
            </form>
          </section>

          <TransactionList transactions={transactionsQuery.data ?? []} />
        </div>
      </main>
    </AppShell>
  )
}

export function FarmerLotsPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const initialNotice = (location.state as { saleCreatedNotice?: string } | null)?.saleCreatedNotice ?? ''
  const [notice, setNotice] = useState(initialNotice)
  const transactionsQuery = useTransactionsQuery()

  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.farmerLots.eyebrow')}</span>
            <h1>{t('pages.farmerLots.title')}</h1>
            <p>{t('pages.farmerLots.subtitle')}</p>
          </div>
          <Link to="/farmer/sale" className="button button-primary button-small">
            {t('nav.farmerSale')}
          </Link>
        </div>

        {notice ? (
          <div className="notice-banner" role="status">
            <Check size={17} />
            {notice}
            <button onClick={() => setNotice('')} aria-label={t('common.dismiss')}>
              <X size={16} />
            </button>
          </div>
        ) : null}

        <div className="buyer-sections">
          {transactionsQuery.isPending ? (
            <div className="state-card">{t('common.loading')}</div>
          ) : transactionsQuery.isError ? (
            <div className="state-card error-state" role="alert">
              {transactionsQuery.error instanceof Error ? transactionsQuery.error.message : t('common.errorTitle')}
            </div>
          ) : (
            <TransactionList transactions={transactionsQuery.data ?? []} />
          )}

          <PlaceholderCard
            title={t('pages.farmerLots.placeholderTitle')}
            description={t('pages.farmerLots.placeholderBody')}
          />

          <ParticipantTools api={apiRequest} />
        </div>
      </main>
    </AppShell>
  )
}
