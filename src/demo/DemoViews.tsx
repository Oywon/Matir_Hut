import { useState } from 'react'

export type DemoDistrict = 'ফরিদপুর' | 'পাবনা' | 'রাজবাড়ী'
export type AuditEvent = { actor: string; action: string; reference: string; detail: string; day: number }
type AuditEntry = AuditEvent & { previousHash: string; hash: string }

const bn = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format
const auditExamples: AuditEvent[] = [
  { actor: 'কৃষক', action: 'বিক্রি রেকর্ড', reference: 'S-1', detail: 'ফরিদপুর · ২,০০০ কেজি', day: 0 },
  { actor: 'ক্রেতা', action: 'বিক্রি নিশ্চিত', reference: 'L-001', detail: 'বিক্রি S-1 থেকে লট তৈরি', day: 0 },
]

async function entryHash(entry: Omit<AuditEntry, 'hash'>) {
  const data = JSON.stringify([entry.previousHash, entry.actor, entry.action, entry.reference, entry.detail, entry.day])
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function makeChain(events: AuditEvent[]) {
  const entries: AuditEntry[] = []
  for (const event of events) {
    const entry = { ...event, previousHash: entries.at(-1)?.hash ?? '0'.repeat(64) }
    entries.push({ ...entry, hash: await entryHash(entry) })
  }
  return entries
}

async function firstMismatch(entries: AuditEntry[]) {
  let previousHash = '0'.repeat(64)
  for (const [index, entry] of entries.entries()) {
    if (entry.previousHash !== previousHash || await entryHash(entry) !== entry.hash) return index + 1
    previousHash = entry.hash
  }
  return null
}

export function DemoAudit({ events, normalDays, watchDays }: { events: AuditEvent[]; normalDays: number; watchDays: number }) {
  const [tampered, setTampered] = useState(false)
  const [chain, setChain] = useState<AuditEntry[]>([])
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  const [mismatch, setMismatch] = useState(false)
  const entries = events.length ? events : auditExamples

  async function verify() {
    setBusy(true)
    setResult('')
    try {
      const original = await makeChain(entries)
      const copy = original.map((entry, index) => index === 0 && tampered
        ? { ...entry, detail: `${entry.detail} (পরিবর্তিত)` }
        : entry)
      const failure = await firstMismatch(copy)
      setChain(copy)
      setMismatch(failure !== null)
      setResult(failure === null ? 'চেইন ঠিক আছে। প্রতিটি এন্ট্রির হ্যাশ মিলেছে।' : `এন্ট্রি ${bn(failure)}-এ পরিবর্তন ধরা পড়েছে। হ্যাশ মিলছে না।`)
    } catch {
      setMismatch(true)
      setResult('এই ব্রাউজারে হ্যাশ যাচাই চালানো যায়নি। HTTPS বা localhost থেকে আবার চেষ্টা করুন।')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <section className="content-card demo-card">
      <h2>অডিট চেইন যাচাই</h2>
      {!events.length && <p>নিজের বিক্রি রেকর্ড করার আগে এই নমুনা এন্ট্রিগুলো দিয়ে যাচাই করতে পারেন।</p>}
      <div className="demo-practice-actions">
        <button className="button button-primary" disabled={busy} onClick={verify}>{busy ? 'যাচাই চলছে…' : 'চেইন যাচাই করুন'}</button>
        <label className="demo-check"><input type="checkbox" checked={tampered} disabled={busy} onChange={(event) => {
          setTampered(event.target.checked)
          setResult('')
          setChain([])
        }} /> ডেমো কপির প্রথম এন্ট্রি বদলে দেখুন</label>
      </div>
      {result && <p role="status" className={`demo-result${mismatch ? ' demo-warning' : ''}`}>{result}</p>}
      <ol className="demo-audit-list">
        {(chain.length ? chain : entries).map((entry, index) => <li key={index}>
          <span><strong>{entry.action}</strong> · {entry.actor} · দিন {bn(entry.day)}<small>{entry.reference} · {entry.detail}</small></span>
          {'hash' in entry && <code title={String(entry.hash)}>{String(entry.hash).slice(0, 12)}…</code>}
        </li>)}
      </ol>
    </section>
    <section className="content-card demo-card">
      <h2>রাডারের মজুত-সীমা</h2>
      <dl className="demo-facts">
        <div><dt>ডেমোর সাধারণ মজুতকাল</dt><dd>{bn(normalDays)} দিন</dd></div>
        <div><dt>এই বয়স পার হলে পর্যালোচনার সংকেত</dt><dd>{bn(watchDays)} দিন</dd></div>
        <div><dt>এই অনুশীলনের অডিট এন্ট্রি</dt><dd>{bn(events.length)}</dd></div>
      </dl>
    </section>
  </>
}

const divisions = [
  ['ঢাকা', 'ঢাকা', 'ফরিদপুর', 'গাজীপুর', 'গোপালগঞ্জ', 'কিশোরগঞ্জ', 'মাদারীপুর', 'মানিকগঞ্জ', 'মুন্সীগঞ্জ', 'নারায়ণগঞ্জ', 'নরসিংদী', 'রাজবাড়ী', 'শরীয়তপুর', 'টাঙ্গাইল'],
  ['চট্টগ্রাম', 'বান্দরবান', 'ব্রাহ্মণবাড়িয়া', 'চাঁদপুর', 'চট্টগ্রাম', 'কুমিল্লা', 'কক্সবাজার', 'ফেনী', 'খাগড়াছড়ি', 'লক্ষ্মীপুর', 'নোয়াখালী', 'রাঙামাটি'],
  ['রাজশাহী', 'বগুড়া', 'জয়পুরহাট', 'নওগাঁ', 'নাটোর', 'চাঁপাইনবাবগঞ্জ', 'পাবনা', 'রাজশাহী', 'সিরাজগঞ্জ'],
  ['খুলনা', 'বাগেরহাট', 'চুয়াডাঙ্গা', 'যশোর', 'ঝিনাইদহ', 'খুলনা', 'কুষ্টিয়া', 'মাগুরা', 'মেহেরপুর', 'নড়াইল', 'সাতক্ষীরা'],
  ['বরিশাল', 'বরগুনা', 'বরিশাল', 'ভোলা', 'ঝালকাঠি', 'পটুয়াখালী', 'পিরোজপুর'],
  ['রংপুর', 'দিনাজপুর', 'গাইবান্ধা', 'কুড়িগ্রাম', 'লালমনিরহাট', 'নীলফামারী', 'পঞ্চগড়', 'রংপুর', 'ঠাকুরগাঁও'],
  ['ময়মনসিংহ', 'জামালপুর', 'ময়মনসিংহ', 'নেত্রকোণা', 'শেরপুর'],
  ['সিলেট', 'হবিগঞ্জ', 'মৌলভীবাজার', 'সুনামগঞ্জ', 'সিলেট'],
]

const districtStatuses = {
  clear: 'কোনো ডেমো সংকেত নেই',
  review: 'পর্যালোচনাধীন',
  dismissed: 'সংকেত খারিজ',
  escalated: 'কর্তৃপক্ষের কাছে পাঠানো',
}

export function DemoAuthority({ district, flagged, decision, caseId, lot }: {
  district: DemoDistrict
  flagged: boolean
  decision: { status: 'escalated' | 'dismissed'; reason: string } | null
  caseId: string
  lot: string
}) {
  const [selected, setSelected] = useState<string>(district)
  const status = flagged ? decision?.status ?? 'review' : 'clear'
  const selectedStatus = selected === district ? status : 'clear'
  return <section className="content-card demo-card">
    <h2>জাতীয় জেলা চিত্র · ৬৪ জেলা</h2>
    <ul className="demo-legend">
      {Object.entries(districtStatuses).map(([key, label]) => <li key={key}><span className={`demo-dot demo-${key}`} aria-hidden="true" />{label}</li>)}
    </ul>
    {divisions.map(([division, ...names]) => <div className="demo-division" key={division}>
      <h3>{division} বিভাগ</h3>
      <div>{names.map((name) => {
        const districtStatus = name === district ? status : 'clear'
        return <button key={name} className={`demo-district demo-${districtStatus}`} aria-pressed={selected === name}
          aria-label={`${name} · ${districtStatuses[districtStatus]}`} onClick={() => setSelected(name)}>{name}</button>
      })}</div>
    </div>)}
    <div className="demo-result" role="status">
      <strong>{selected}</strong> · {districtStatuses[selectedStatus]}
      {selectedStatus === 'escalated' && <p>কেস {caseId} · লট {lot}। মডারেটরের সিদ্ধান্তের কারণ — {decision?.reason}</p>}
    </div>
  </section>
}

export function DemoImpact() {
  const [kilograms, setKilograms] = useState('5')
  const [afterPrice, setAfterPrice] = useState('43')
  const beforePrice = 48
  const quantity = Number(kilograms)
  const selectedPrice = Number(afterPrice)
  const valid = kilograms !== '' && afterPrice !== '' && quantity >= 0 && quantity <= 1000 && selectedPrice >= 0 && selectedPrice <= 10000
  const change = (beforePrice - selectedPrice) * quantity
  return <section className="content-card demo-card">
    <h2>পরিবারের মাসিক খরচ</h2>
    <p>এই উদাহরণে আগের খুচরা দর ৪৮ টাকা/কেজি। পরের দর এবং মাসে কত পেঁয়াজ কেনেন তা বদলে দেখুন।</p>
    <div className="demo-fields">
      <label className="demo-field">মাসে পেঁয়াজ কেনেন (কেজি)<input type="number" min="0" max="1000" step="0.1" value={kilograms} onChange={(event) => setKilograms(event.target.value)} /></label>
      <label className="demo-field">পরের খুচরা দর (টাকা/কেজি)<input type="number" min="0" max="10000" step="0.01" value={afterPrice} onChange={(event) => setAfterPrice(event.target.value)} /></label>
    </div>
    {valid ? <>
      <dl className="demo-facts">
        <div><dt>আগের মাসিক খরচ</dt><dd>{bn(beforePrice * quantity)} টাকা</dd></div>
        <div><dt>পরের মাসিক খরচ</dt><dd>{bn(selectedPrice * quantity)} টাকা</dd></div>
      </dl>
      <p className="demo-result" role="status">{change >= 0 ? 'মাসে সাশ্রয়' : 'মাসে অতিরিক্ত খরচ'} <strong>{bn(Math.abs(change))} টাকা</strong>।</p>
    </> : <p className="demo-result demo-warning" role="status">পরিমাণ ০–১,০০০ কেজি ও দর ০–১০,০০০ টাকার মধ্যে লিখুন।</p>}
    <p>সিমুলেটরের ফল আপনার দেওয়া দরের ওপর নির্ভর করে। এটি সম্ভাব্য খরচের উদাহরণ।</p>
  </section>
}
