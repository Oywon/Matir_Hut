import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, CircleHelp, MapPin, TrendingUp } from 'lucide-react'
import { PriceTrendChart } from '../charts'
import type { ChartProvenance, TrendPoint } from '../charts'

type Api = <T>(path: string, init?: RequestInit) => Promise<T>

type TrendResponse = {
  crop: string
  district: string
  upazila: string
  window_days: number
  points: TrendPoint[]
  source_label: string
  simulated: boolean
  is_forecast: boolean
}

const UPAZILAS = ['Faridpur Sadar', 'Boalmari', 'Nagarkanda']

export function TrendPage({ api }: { api: Api }) {
  const [upazila, setUpazila] = useState('Faridpur Sadar')
  const [days, setDays] = useState(30)

  const trend = useQuery({
    queryKey: ['price-trend', upazila, days],
    queryFn: () =>
      api<TrendResponse>(
        `/prices/trend?district=Faridpur&upazila=${encodeURIComponent(upazila)}&crop=onion&days=${days}`,
      ),
  })

  const provenance: ChartProvenance | undefined = trend.data
    ? {
        sourceLabel: trend.data.source_label,
        // The latest recorded day, not the render time: the chart describes
        // recorded history, so the timestamp must come from the data.
        updatedAt: trend.data.points.at(-1)?.date ?? trend.data.source_label,
        simulated: trend.data.simulated,
        calculationTitle: 'এটি কীভাবে হিসাব করা হয়েছে',
        calculationSteps: [
          'নির্দিষ্ট উপজেলা ও ফসলের বাজার পর্যবেক্ষণ সংগ্রহ করা হয়।',
          'নিশ্চিত হওয়া কৃষক বিক্রয়গুলো একই সঙ্গে যুক্ত করা হয়।',
          'প্রতিদিনের সর্বনিম্ন, সর্বোচ্চ ও গড় দাম হিসাব করা হয়।',
          'ধারাটি বর্ণনামূলক; এটি ভবিষ্যদ্বাণী নয়।',
        ],
        uncertaintyNote:
          'পর্যাপ্ত তথ্য না থাকলে ধারা অসম্পূর্ণ হয়। প্রদর্শিত দাম সিমুলেটেড হলে তা স্পষ্টভাবে চিহ্নিত করা হয়।',
      }
    : undefined

  return (
    <div className="app-shell">
      <main className="container market-main">
        <div className="page-kicker">
          <span className="eyebrow plain">ধারা</span>
          <span className="fresh-dot" /> পর্যবেক্ষণ ও নিশ্চিত বিক্রয়ের ইতিহাস
        </div>
        <div className="market-heading">
          <div>
            <h1>দামের ধারা</h1>
            <p>
              সময়ের পরিচয়ে দাম কেমন বদলেছে তা দেখুন। এটি বর্ণনামূলক ইতিহাস, ভবিষ্যদ্বাণী নয়।
            </p>
          </div>
          <div className="trend-controls">
            <label className="location-select">
              <MapPin size={16} />
              <select value={upazila} onChange={(event) => setUpazila(event.target.value)}>
                {UPAZILAS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <label className="location-select">
              <TrendingUp size={16} />
              <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                <option value={7}>গত ৭ দিন</option>
                <option value={30}>গত ৩০ দিন</option>
                <option value={90}>গত ৯০ দিন</option>
                <option value={365}>গত এক বছর</option>
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
        </div>

        {trend.isPending && <div className="state-card">দামের ধারা লোড হচ্ছে…</div>}
        {trend.isError && (
          <div className="state-card error-state">
            <CircleHelp size={22} />
            <div>
              <strong>ধারার তথ্য পাওয়া যায়নি</strong>
              <p>{trend.error.message}</p>
            </div>
          </div>
        )}

        {trend.data && (
          <>
            {trend.data.simulated && (
              <div className="simulation-banner">
                <span>DEMO DATA</span> এই পাইলট পরিবেশে প্রদর্শিত তথ্য সিমুলেটেড; বাস্তব বাজারদর নয়।
              </div>
            )}
            <PriceTrendChart
              data={trend.data.points}
              provenance={provenance}
              loading={trend.isPending}
              onRetry={() => void trend.refetch()}
            />
            <section className="content-card">
              <div className="card-title-row">
                <div>
                  <h2>সারসংক্ষেপ</h2>
                  <p>
                    {trend.data.upazila}, {trend.data.district} · {trend.data.crop}
                  </p>
                </div>
                <TrendingUp size={19} />
              </div>
              {trend.data.points.length ? (
                <div className="observation-list">
                  {trend.data.points.slice(-8).reverse().map((point) => (
                    <div className="observation" key={point.date}>
                      <span className="market-avatar">
                        <TrendingUp size={16} />
                      </span>
                      <span className="observation-name">
                        <strong>{point.date}</strong>
                        <small>
                          {point.source_label} · {point.observation_count}টি তথ্য
                        </small>
                      </span>
                      <b>
                        ৳{point.average.toFixed(2)}
                        <small>
                          ({point.minimum.toFixed(0)}–{point.maximum.toFixed(0)})
                        </small>
                      </b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-note">এই সময়ের জন্য কোনো তথ্য নেই।</p>
              )}
            </section>
          </>
        )}

        <Link className="back-link" to="/market">
          <ArrowRight size={15} /> আজকের বাজারদর দেখুন
        </Link>
      </main>
    </div>
  )
}
