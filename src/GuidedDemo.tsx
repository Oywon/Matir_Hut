import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, ClipboardCheck, Landmark, PackageCheck, Play, RotateCcw, ShieldCheck, ShoppingBasket, TrendingUp, Wheat, X } from 'lucide-react'
import { DemoAudit, DemoAuthority, DemoImpact } from './demo/DemoViews'
import type { AuditEvent, DemoDistrict } from './demo/DemoViews'
import './GuidedDemo.css'

const districts = {
  ফরিদপুর: { cost: 24, transport: 2, loss: 1, market: 30 },
  পাবনা: { cost: 25, transport: 2.5, loss: 1, market: 32 },
  রাজবাড়ী: { cost: 23, transport: 2, loss: 1.5, market: 29 },
}
const bn = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format
const dateLabel = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long', timeZone: 'UTC' }).format
const startDate = '2026-07-01'
const normalDays = 30
const watchDays = normalDays * 2
const sampleAge = 75
const caseId = 'R-001'

const steps = [
  { role: 'কৃষক', title: 'ন্যায্য দাম ও হিসাব দেখুন', why: 'উৎপাদনের খরচ ও স্থানীয় বাজারের দর জানা থাকলে কৃষক দরদাম করার সময় নিজের প্রস্তাব যাচাই করতে পারেন।' },
  { role: 'কৃষক', title: 'বিক্রি রেকর্ড করুন', why: 'পরিমাণ ও প্রতি কেজির দর লিখলে ক্রেতা একই তথ্য দেখে নিশ্চিত করতে পারেন।' },
  { role: 'ক্রেতা', title: 'বিক্রি নিশ্চিত করুন', why: 'কৃষক তথ্য জমা দেন, ক্রেতা মিলিয়ে দেখেন। দুই পক্ষের সম্মতিতে পেঁয়াজের যাচাইকৃত লট তৈরি হয়।' },
  { role: 'ক্রেতা', title: 'মজুতের কারণ ও ছাড়ের তারিখ জানান', why: 'কেন এবং কত দিন মজুত রাখা হচ্ছে, তা জানালে স্বাভাবিক মজুত ও পর্যালোচনার প্রয়োজন আলাদা করে বোঝা যায়।' },
  { role: 'অ্যাডমিন', title: 'অডিট চেইন যাচাই করুন', why: 'কে কখন কী করেছেন তা ধারাবাহিকভাবে লেখা থাকে। কোনো রেকর্ড বদলালে যাচাইয়ে তার হ্যাশ আর মেলে না।' },
  { role: 'মডারেটর', title: 'রাডার সংকেত ও প্রমাণ পর্যালোচনা করুন', why: 'সংকেত প্রমাণ দেখার অনুরোধ। মজুতের কারণ, আপিল ও অন্যান্য তথ্য দেখে মডারেটর সিদ্ধান্ত নেন।' },
  { role: 'কর্তৃপক্ষ', title: 'জেলাভিত্তিক অবস্থা ও পাঠানো কেস দেখুন', why: 'জেলার অবস্থা এক নজরে দেখা যায়। কেসের বিস্তারিত শুধু মডারেটর কর্তৃপক্ষের কাছে পাঠালে খোলা যায়।' },
  { role: 'ক্রেতা', title: 'বাজারে লট ছাড়ুন', why: 'কত পেঁয়াজ বাজারে গেল আর কত গুদামে আছে, তা একই লটের রেকর্ডে যোগ হয়।' },
  { role: 'ভোক্তা / জনগণ', title: 'সমষ্টিগত বাজারতথ্য দেখুন', why: 'ভোক্তা এলাকার বাজারদর দেখতে পারেন। ব্যক্তিগত বিক্রির তথ্য গোপন রাখতে যথেষ্ট কৃষকের তথ্য একত্র হতে হয়।' },
  { role: 'ইমপ্যাক্ট সিমুলেটর', title: 'আগে ও পরের বাজার তুলনা করুন', why: 'দুই পরিস্থিতিতে দাম বদলালে পরিবারের মাসিক খরচ কতটা বদলাতে পারে, তা উদাহরণ দিয়ে দেখুন।' },
] as const

const roles = [
  { step: 0, detail: 'ন্যায্য দাম দেখুন ও বিক্রি রেকর্ড করুন', Icon: Wheat },
  { step: 2, detail: 'বিক্রি নিশ্চিত করুন, মজুত জানান ও লট ছাড়ুন', Icon: PackageCheck },
  { step: 5, detail: 'রাডার সংকেত ও প্রমাণ দেখে সিদ্ধান্ত নিন', Icon: ClipboardCheck },
  { step: 6, detail: 'জেলার অবস্থা ও পাঠানো কেস দেখুন', Icon: Landmark },
  { step: 8, detail: 'এলাকার সমষ্টিগত বাজারদর দেখুন', Icon: ShoppingBasket },
  { step: 4, detail: 'অডিট চেইন ও সংকেতের সীমা যাচাই করুন', Icon: ShieldCheck },
  { step: 9, detail: 'দুই পরিস্থিতিতে পরিবারের খরচ তুলনা করুন', Icon: TrendingUp },
]

type Sale = { id: number; quantity: number; price: number; district: DemoDistrict; status: 'pending' | 'confirmed' | 'rejected'; rejectionReason?: string }
type Stock = { reason: string; releaseDate: string }
type Decision = { status: 'dismissed' | 'escalated'; reason: string }

function guidance(district: DemoDistrict) {
  const { cost, transport, loss, market } = districts[district]
  const costPlus = (cost + transport + loss) * 1.12
  const midpoint = (costPlus + market) / 2
  return { cost, transport, loss, market, costPlus, min: Math.round(midpoint * 94) / 100, max: Math.round(midpoint * 106) / 100 }
}

function field(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}

function DemoCard({ title, children }: { title: string; children: ReactNode }) {
  return <section className="content-card demo-card"><h2>{title}</h2>{children}</section>
}

function DemoStatus({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return <p className={`demo-result${warning ? ' demo-warning' : ''}`} role="status">{children}</p>
}

export function GuidedDemo() {
  const [step, setStep] = useState<number | null>(null)
  const [district, setDistrict] = useState<DemoDistrict>('ফরিদপুর')
  const [sale, setSale] = useState<Sale | null>(null)
  const [stock, setStock] = useState<Stock | null>(null)
  const [age, setAge] = useState(0)
  const [appeal, setAppeal] = useState('')
  const [decision, setDecision] = useState<Decision | null>(null)
  const [released, setReleased] = useState(0)
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [formError, setFormError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const current = step === null ? null : steps[step]
  const price = guidance(district)
  const confirmed = sale?.status === 'confirmed'
  const lot = confirmed ? `L-${String(sale.id).padStart(3, '0')}` : ''
  const remaining = confirmed ? sale.quantity - released : 0
  const flagged = age > watchDays

  useEffect(() => {
    heading.current?.focus()
  }, [step])

  function goTo(index: number | null) {
    setFormError('')
    setStep(index)
    window.scrollTo(0, 0)
  }

  function reset() {
    setDistrict('ফরিদপুর')
    setSale(null)
    setStock(null)
    setAge(0)
    setAppeal('')
    setDecision(null)
    setReleased(0)
    setEvents([])
    goTo(null)
  }

  function log(actor: string, action: string, reference: string, detail: string) {
    setEvents((previous) => [...previous, { actor, action, reference, detail, day: age }])
  }

  function recordSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const quantity = Number(field(form, 'quantity'))
    const offeredPrice = Number(field(form, 'price'))
    const id = (sale?.id ?? 0) + 1
    setSale({ id, quantity, price: offeredPrice, district, status: 'pending' })
    log('কৃষক', 'বিক্রি রেকর্ড', `S-${id}`, `${district} · ${bn(quantity)} কেজি · ${bn(offeredPrice)} টাকা/কেজি`)
  }

  function respondToSale(response: 'confirmed' | 'rejected', reason = '') {
    if (sale?.status !== 'pending') return
    setFormError('')
    setSale({ ...sale, status: response, rejectionReason: reason })
    if (response === 'confirmed') {
      log('ক্রেতা', 'বিক্রি নিশ্চিত', `L-${String(sale.id).padStart(3, '0')}`, `বিক্রি S-${sale.id} থেকে লট তৈরি`)
    } else {
      log('ক্রেতা', 'বিক্রি ফেরত', `S-${sale.id}`, reason)
    }
  }

  function submitText(event: FormEvent<HTMLFormElement>, key: string, save: (value: string, form: FormData) => void) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = field(form, key)
    if (!value) {
      setFormError('অনুগ্রহ করে কারণ বা ব্যাখ্যা লিখুন।')
      return
    }
    setFormError('')
    save(value, form)
  }

  function nextAction(label: string, index: number) {
    return <button type="button" className="button button-outline" onClick={() => goTo(index)}>{label} <ChevronRight size={16} aria-hidden="true" /></button>
  }

  function stepContent() {
    switch (step) {
      case 0:
        return <DemoCard title="পেঁয়াজের ন্যায্য দামের পরিসর">
          <div className="demo-field">
            <label htmlFor="demo-price-district">জেলা</label>
            <select id="demo-price-district" value={district} onChange={(event) => setDistrict(event.target.value as DemoDistrict)}>
              {Object.keys(districts).map((name) => <option key={name}>{name}</option>)}
            </select>
          </div>
          <div className="demo-price"><strong>{bn(price.min)}–{bn(price.max)}</strong> টাকা/কেজি</div>
          <details className="demo-details">
            <summary>কীভাবে হিসাব হলো?</summary>
            <dl className="demo-facts">
              <div><dt>উৎপাদন খরচ</dt><dd>{bn(price.cost)} টাকা</dd></div>
              <div><dt>পরিবহন</dt><dd>{bn(price.transport)} টাকা</dd></div>
              <div><dt>ক্ষয়</dt><dd>{bn(price.loss)} টাকা</dd></div>
              <div><dt>১২% লাভসহ মোট</dt><dd>{bn(price.costPlus)} টাকা</dd></div>
              <div><dt>স্থানীয় বাজারদর</dt><dd>{bn(price.market)} টাকা</dd></div>
            </dl>
            <p>প্রতি কেজির লাভসহ খরচ ও বাজারদরের গড় থেকে ৬% কম–বেশি ধরে এই উদাহরণের পরিসর বের করা হয়েছে।</p>
          </details>
        </DemoCard>
      case 1:
        return <DemoCard title="বিক্রির তথ্য দিন">
          {sale && sale.status !== 'rejected' ? <>
            <DemoStatus>বিক্রি S-{sale.id} · {sale.district} · {bn(sale.quantity)} কেজি · {bn(sale.price)} টাকা/কেজি। {confirmed ? 'ক্রেতা নিশ্চিত করেছেন।' : 'ক্রেতার নিশ্চিতকরণের অপেক্ষায়।'}</DemoStatus>
            {nextAction('ক্রেতার কাছে যান', 2)}
          </> : <>
            {sale?.status === 'rejected' && <DemoStatus warning>ক্রেতা বিক্রি ফেরত দিয়েছেন। কারণ — {sale.rejectionReason}</DemoStatus>}
            <p>জেলা <strong>{district}</strong> · ন্যায্য দামের উদাহরণ {bn(price.min)}–{bn(price.max)} টাকা/কেজি</p>
            <form className="demo-form" onSubmit={recordSale}>
              <div className="demo-fields">
                <label className="demo-field">পরিমাণ (কেজি)<input name="quantity" type="number" min="1" max="100000" step="1" defaultValue={sale?.quantity ?? 2000} required /></label>
                <label className="demo-field">প্রস্তাবিত দাম (টাকা/কেজি)<input name="price" type="number" min="0.01" max="10000" step="0.01" defaultValue={sale?.price ?? 26.8} required /></label>
              </div>
              <button className="button button-primary">বিক্রি রেকর্ড করুন</button>
            </form>
          </>}
        </DemoCard>
      case 2:
        return <DemoCard title="অপেক্ষমাণ বিক্রি নিশ্চিতকরণ">
          {!sale ? <><p>কৃষক বিক্রি রেকর্ড করলে সেটি এখানে দেখা যাবে।</p>{nextAction('বিক্রি রেকর্ড করুন', 1)}</> : <>
            <dl className="demo-facts">
              <div><dt>বিক্রি</dt><dd>S-{sale.id}</dd></div>
              <div><dt>এলাকা ও ফসল</dt><dd>{sale.district} · পেঁয়াজ</dd></div>
              <div><dt>পরিমাণ</dt><dd>{bn(sale.quantity)} কেজি</dd></div>
              <div><dt>প্রস্তাবিত দাম</dt><dd>{bn(sale.price)} টাকা/কেজি</dd></div>
            </dl>
            {sale.price < guidance(sale.district).min && <DemoStatus warning>এই দর উদাহরণের ন্যায্য দামের নিচে। দুই পক্ষ তথ্য মিলিয়ে সিদ্ধান্ত নিন।</DemoStatus>}
            {sale.status === 'pending' && <div className="demo-practice-actions">
              <button className="button button-primary" onClick={() => respondToSale('confirmed')}>বিক্রি নিশ্চিত করুন</button>
              <details className="demo-details">
                <summary>বিক্রি ফেরত দিন</summary>
                <form className="demo-form" onSubmit={(event) => submitText(event, 'reason', (reason) => respondToSale('rejected', reason))}>
                  <label className="demo-field">ফেরতের কারণ<input name="reason" required maxLength={200} /></label>
                  <button className="button button-outline">কারণসহ ফেরত দিন</button>
                </form>
              </details>
            </div>}
            {confirmed && <><DemoStatus>যাচাইকৃত লট {lot} তৈরি হয়েছে।</DemoStatus>{nextAction('মজুত ঘোষণা করুন', 3)}</>}
            {sale.status === 'rejected' && <><DemoStatus warning>এই বিক্রি ফেরত গেছে। লট তৈরি হয়নি।</DemoStatus>{nextAction('কৃষকের কাছে ফিরুন', 1)}</>}
          </>}
        </DemoCard>
      case 3:
        return <>
          <DemoCard title="আমার মজুত লট">
            {!confirmed ? <><p>ক্রেতা বিক্রি নিশ্চিত করলে এখানে লট দেখা যাবে।</p>{nextAction('বিক্রি নিশ্চিত করুন', 2)}</> : <>
              <p><strong>{lot}</strong> · {sale.district} · গুদামে {bn(remaining)} কেজি</p>
              {!stock ? <form className="demo-form" onSubmit={(event) => submitText(event, 'reason', (reason, form) => {
                const releaseDate = field(form, 'release')
                setStock({ reason, releaseDate })
                log('ক্রেতা', 'মজুত ঘোষণা', lot, `${reason} · ছাড়ের তারিখ ${releaseDate}`)
              })}>
                <div className="demo-fields">
                  <label className="demo-field">মজুতের কারণ<input name="reason" required maxLength={200} defaultValue="বাজারে পরিবহনের অপেক্ষা" /></label>
                  <label className="demo-field">ছাড়ের পরিকল্পিত তারিখ<input name="release" type="date" min={startDate} max="2027-06-30" defaultValue="2026-07-31" required /></label>
                </div>
                <p className="demo-date-note">ডেমোতে মজুত শুরুর তারিখ {dateLabel(new Date(startDate))}।</p>
                <button className="button button-primary">মজুত ঘোষণা করুন</button>
              </form> : <>
                <dl className="demo-facts">
                  <div><dt>মজুতের কারণ</dt><dd>{stock.reason}</dd></div>
                  <div><dt>পরিকল্পিত ছাড়</dt><dd>{dateLabel(new Date(stock.releaseDate))}</dd></div>
                  <div><dt>ডেমোতে মজুতের বয়স</dt><dd>{bn(age)} দিন</dd></div>
                  <div><dt>সাধারণ সময় / নজর-সীমা</dt><dd>{bn(normalDays)} দিন / {bn(watchDays)} দিন</dd></div>
                </dl>
                {flagged && <DemoStatus warning>অস্বাভাবিক ধরন, পর্যালোচনা করুন। লটের বয়স নজর-সীমা পার করেছে।</DemoStatus>}
                {!flagged && remaining > 0 &&
                  <button className="button button-outline" onClick={() => {
                    setAge(sampleAge)
                    setEvents((previous) => [...previous, { actor: 'রাডার', action: 'পর্যালোচনার সংকেত', reference: lot, detail: `মজুতের বয়স ${bn(sampleAge)} দিন, নজর-সীমা ${bn(watchDays)} দিন`, day: sampleAge }])
                  }}>ডেমোতে {bn(sampleAge)} দিন এগিয়ে দেখুন</button>}
              </>}
            </>}
          </DemoCard>
          {flagged && <DemoCard title="সংকেতের বিরুদ্ধে আপিল">
            {appeal ? <DemoStatus>আপিল জমা হয়েছে। {appeal}</DemoStatus> : decision ? <p>মডারেটরের পর্যালোচনা শেষ হয়েছে।</p> :
              <form className="demo-form" onSubmit={(event) => submitText(event, 'appeal', (reason) => {
                setAppeal(reason)
                log('ক্রেতা', 'আপিল জমা', lot, reason)
              })}>
                <label className="demo-field">মজুতের ব্যাখ্যা<textarea name="appeal" placeholder="যেমন, বৃষ্টিতে পরিবহন বন্ধ ছিল।" maxLength={300} required /></label>
                <button className="button button-primary">আপিল জমা দিন</button>
              </form>}
          </DemoCard>}
        </>
      case 4:
        return <DemoAudit events={events} normalDays={normalDays} watchDays={watchDays} />
      case 5:
        return <DemoCard title="রাডার সারি ও প্রমাণ">
          {!flagged ? <><p>মজুতের নজর-সীমা পার হলে এখানে প্রমাণসহ সংকেত দেখা যাবে।</p>{nextAction('মজুত ধাপে যান', 3)}</> : <>
            <DemoStatus warning>{caseId} · {sale?.district} · অস্বাভাবিক ধরন, পর্যালোচনা করুন</DemoStatus>
            <dl className="demo-facts">
              <div><dt>সংশ্লিষ্ট লট</dt><dd>{lot}</dd></div>
              <div><dt>যে নিয়মে সংকেত এসেছে</dt><dd>{bn(age)} দিনের মজুত · সীমা {bn(watchDays)} দিন</dd></div>
              <div><dt>মজুতের ঘোষণা</dt><dd>{stock?.reason}</dd></div>
              <div><dt>পরিকল্পিত ছাড়</dt><dd>{stock && dateLabel(new Date(stock.releaseDate))}</dd></div>
              <div><dt>ক্রেতার আপিল</dt><dd>{appeal || 'আপিল জমা পড়েনি'}</dd></div>
            </dl>
            {decision ? <DemoStatus>{decision.status === 'escalated' ? 'কর্তৃপক্ষের কাছে পাঠানো হয়েছে।' : 'সংকেত খারিজ হয়েছে।'} {decision.reason}</DemoStatus> :
              <form className="demo-form" onSubmit={(event) => submitText(event, 'reason', (reason, form) => {
                const status = field(form, 'decision') === 'dismissed' ? 'dismissed' : 'escalated'
                setDecision({ status, reason })
                log('মডারেটর', status === 'dismissed' ? 'সংকেত খারিজ' : 'কর্তৃপক্ষের কাছে পাঠানো', caseId, reason)
              })}>
                <div className="demo-field">
                  <label htmlFor="demo-moderator-decision">মডারেটরের সিদ্ধান্ত</label>
                  <select id="demo-moderator-decision" name="decision">
                    <option value="escalated">কর্তৃপক্ষের কাছে পাঠান</option>
                    <option value="dismissed">কারণ গ্রহণ করে সংকেত খারিজ করুন</option>
                  </select>
                </div>
                <label className="demo-field">সিদ্ধান্তের কারণ<textarea name="reason" placeholder="প্রমাণ দেখে আপনার সিদ্ধান্তের কারণ লিখুন" maxLength={300} required /></label>
                <button className="button button-primary">সিদ্ধান্ত রেকর্ড করুন</button>
              </form>}
          </>}
        </DemoCard>
      case 6:
        return <DemoAuthority district={sale?.district ?? district} flagged={flagged} decision={decision} caseId={caseId} lot={lot} />
      case 7:
        return <DemoCard title="বাজারে পেঁয়াজ ছাড়">
          {!stock ? <><p>নিশ্চিত লটের মজুত ঘোষণা করলে এখান থেকে বাজারে ছাড়ের রেকর্ড দেওয়া যাবে।</p>{nextAction('মজুত ঘোষণা করুন', 3)}</> : <>
            <dl className="demo-facts">
              <div><dt>লট</dt><dd>{lot}</dd></div>
              <div><dt>বাজারে ছাড়া হয়েছে</dt><dd>{bn(released)} কেজি</dd></div>
              <div><dt>গুদামে বাকি</dt><dd>{bn(remaining)} কেজি</dd></div>
            </dl>
            {remaining > 0 ? <form key={remaining} className="demo-form" onSubmit={(event) => {
              event.preventDefault()
              const quantity = Number(field(new FormData(event.currentTarget), 'quantity'))
              if (quantity < 1 || quantity > remaining) return
              setReleased(released + quantity)
              log('ক্রেতা', 'বাজারে ছাড়', lot, `${bn(quantity)} কেজি ছাড়া হয়েছে`)
            }}>
              <label className="demo-field">ছাড়ের পরিমাণ (কেজি)<input name="quantity" type="number" min="1" max={remaining} step="1" defaultValue={remaining} required /></label>
              <button className="button button-primary">বাজারে ছাড় রেকর্ড করুন</button>
            </form> : <DemoStatus>এই লটের পুরো পরিমাণ বাজারে ছাড়ের রেকর্ড হয়েছে।</DemoStatus>}
          </>}
        </DemoCard>
      case 8:
        return <DemoCard title="এলাকার পেঁয়াজের বাজারদর">
          <p><strong>{sale?.district ?? district}</strong> · সমষ্টিগত তথ্যের উদাহরণ</p>
          <dl className="demo-facts">
            <div><dt>খামার পর্যায়ের গড়</dt><dd>৩০ টাকা/কেজি</dd></div>
            <div><dt>পাইকারি গড়</dt><dd>৩৮ টাকা/কেজি</dd></div>
            <div><dt>খুচরা গড়</dt><dd>৪৮ টাকা/কেজি</dd></div>
          </dl>
          <p>এই উদাহরণে অন্তত ৫ জন কৃষকের তথ্য একত্র হয়েছে। তার কম হলে এলাকার ফলাফল প্রকাশ হয় না। এখানে শুধু এলাকার গড় দেখা যায়।</p>
        </DemoCard>
      case 9:
        return <DemoImpact />
    }
  }

  return <div className="guided-demo" lang="bn">
    <div className="demo-disclosure" role="note">সিমুলেটেড তথ্য · অনুশীলনের সব কাজ এই ডেমোর ভেতরেই থাকে</div>
    <main className={`container demo-main${current ? ' demo-active' : ''}`}>
      <div className="demo-topline">
        {current ? <button className="button button-quiet button-small" onClick={() => goTo(null)}><ArrowLeft size={16} aria-hidden="true" /> ভূমিকা বাছাই</button> : <span>মাটির হাটের গাইডেড ডেমো</span>}
        {(current || events.length > 0) && <button className="button button-outline button-small" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> আবার শুরু করুন</button>}
      </div>
      {step === null || !current ? <>
        <h1 ref={heading} tabIndex={-1}>একটি পেঁয়াজের লট অনুসরণ করুন</h1>
        <div className="demo-practice-intro">
          <p>কৃষক কী দামে বিক্রি করেন, ক্রেতা কেন গুদামে রাখেন, আর কখন পেঁয়াজ বাজারে আসে—একই লটের গল্প ধরে সব ধাপ অনুশীলন করুন।</p>
          <button className="button button-primary" onClick={() => goTo(0)}><Play size={18} aria-hidden="true" /> গাইডেড ডেমো শুরু</button>
        </div>
        <h2>আপনার ভূমিকা বেছে নিন</h2>
        <div className="demo-practice-role-grid">
          {roles.map(({ step: index, detail, Icon }) => <button className="demo-practice-role-card" key={index} onClick={() => goTo(index)}>
            <span className="demo-practice-role-icon"><Icon size={21} aria-hidden="true" /></span>
            <span><strong>{steps[index].role}</strong><small>{detail}</small></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>)}
        </div>
      </> : <>
        <nav className="demo-step-list" aria-label="ডেমোর ধাপ">
          {steps.map((item, index) => <button type="button" key={item.title} aria-current={step === index ? 'step' : undefined} aria-label={`ধাপ ${bn(index + 1)} · ${item.title}`} onClick={() => goTo(index)}>{bn(index + 1)}</button>)}
        </nav>
        <div className="demo-step-label">{current.role} · ধাপ {bn(step + 1)} / {bn(steps.length)}</div>
        <h1 ref={heading} tabIndex={-1}>{current.title}</h1>
        <div className="demo-workspace">
          <div className="demo-work" key={step}>
            {stepContent()}
            {formError && <p className="demo-result demo-warning" role="alert">{formError}</p>}
          </div>
          <aside className="demo-explainer"><BookOpen size={21} aria-hidden="true" /><h2>কেন এই ধাপটি দরকার?</h2><p>{current.why}</p></aside>
        </div>
        <div className="demo-controls">
          <div className="container demo-controls-inner">
            <span><strong>ধাপ {bn(step + 1)} / {bn(steps.length)}</strong><span className="demo-controls-title"> · {current.title}</span></span>
            <div className="demo-practice-actions">
              <button className="button button-light" disabled={step === 0} onClick={() => goTo(step - 1)}><ArrowLeft size={17} aria-hidden="true" /> আগের ধাপ</button>
              <button className="button button-light" onClick={() => goTo(step === steps.length - 1 ? null : step + 1)}>
                {step === steps.length - 1 ? 'ডেমো শেষ' : 'পরের ধাপ'} <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button className="button button-light demo-close" onClick={() => goTo(null)} aria-label="ডেমো বন্ধ করুন"><X size={19} aria-hidden="true" /></button>
            </div>
          </div>
        </div>
      </>}
    </main>
  </div>
}
