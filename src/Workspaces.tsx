import { t } from './i18n'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type Api = <T>(path: string, init?: RequestInit) => Promise<T>
type RecordData = Record<string, unknown>
type Field = { name: string; label: string; options?: string[]; type?: string; initial?: string }
const str = (value: unknown) => String(value ?? '')
function Action({ api, title, path, fields, method = 'POST', fixed = {} }: { api: Api; title: string; path: string; fields: Field[]; method?: string; fixed?: RecordData }) {
  const client = useQueryClient()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true); setMessage('')
    try {
      const target = path.replace(/:id/g, encodeURIComponent(str(values.id)))
      delete values.id
      const result = await api<RecordData>(target, { method, body: JSON.stringify({ ...values, ...fixed }) })
      setMessage(t('workspace.saved') + (result?.id ? ' · ' + t('workspace.identifier') + ' ' + str(result.id) : ''))
      await client.invalidateQueries()
    } catch (err) { setMessage(err instanceof Error ? err.message : t('workspace.failed')) }
    finally { setBusy(false) }
  }
  return <section className="content-card"><h2>{title}</h2><form className="form-stack" onSubmit={submit}>{fields.map(f => <label key={f.name}>{f.label}{f.options ? <select name={f.name} defaultValue={f.initial}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : <input name={f.name} type={f.type || 'text'} defaultValue={f.initial} required />}</label>)}<button className="button button-primary" disabled={busy}>{busy ? t('auth.wait') : t('workspace.submit')}</button>{message && <p role="status">{message}</p>}</form></section>
}
const field = (name: string, label: string, initial?: string): Field => ({name,label,initial})
const idField = () => field('id',t('workspace.record'))
const reasonField = () => field('reason',t('workspace.reason'))
export function PublicTools({api}: {api: Api}) {
  const [question,setQuestion] = useState('')
  const [submitted,setSubmitted] = useState('')
  const summary = useQuery({queryKey:['public-summary'],queryFn:()=>api<{groups:RecordData[]; suppressed:boolean; source:string}>('/public/market-summary?district=Faridpur&crop=onion')})
  const answer = useQuery({queryKey:['assistant',submitted],queryFn:()=>api<{answer:string|null;message:string;citations:RecordData[]}>('/assistant/answer?question='+encodeURIComponent(submitted)),enabled:submitted.length>=2})
  return <div className="workspace-grid"><section className="content-card"><h2>{t('workspace.market')}</h2>{summary.isPending ? <p>{t('workspace.loading')}</p> : summary.isError ? <p role="alert">{summary.error.message}</p> : <><p>{summary.data.source === 'Buyer-confirmed farmer contributions; not an official market survey' ? t('market.summarySource') : summary.data.source}</p>{summary.data.suppressed ? <p>{t('workspace.privacy')}</p> : summary.data.groups.map(g=><article key={str(g.upazila)}><h3>{str(g.upazila)}</h3><p>৳{str(g.average_price_per_kg)}{t('workspace.rate')} {str(g.transaction_count_band)} {t('workspace.sales')} {str(g.total_quantity_band)}</p></article>)}</>}</section><section className="content-card"><h2>{t('workspace.assistant')}</h2><form className="form-stack" onSubmit={e=>{e.preventDefault();setSubmitted(question.trim())}}><label>{t('workspace.question')}<input value={question} onChange={e=>setQuestion(e.target.value)} minLength={2} maxLength={500} required/></label><button className="button button-primary">{t('workspace.search')}</button></form>{answer.isFetching && <p>{t('workspace.searching')}</p>}{answer.isError && <p role="alert">{answer.error.message}</p>}{answer.data && <><p>{answer.data.answer || answer.data.message}</p>{answer.data.citations.map((c,i)=><article key={i}><strong>{str(c.title || c.source_label)}</strong><p>{str(c.excerpt)}</p><small>{str(c.source_uri)} {c.synthetic ? ' ' + t('market.synthetic') : ''}</small></article>)}</>}</section></div>
}
export function StaffWorkspace({api,role}: {api:Api;role:string}) {
  const reviewer=role==='moderator'||role==='admin'
  const radar=useQuery({queryKey:['radar'],queryFn:()=>api<{flags:RecordData[];calibration_status:string}>('/moderation/radar'),enabled:reviewer})
  const cases=useQuery({queryKey:['cases'],queryFn:()=>api<RecordData[]>('/moderation/cases'),enabled:reviewer})
  const [bundle,setBundle]=useState('')
  async function inspect(caseId:string){try{setBundle(JSON.stringify(await api('/moderation/cases/'+encodeURIComponent(caseId)+'/evidence-package'),null,2))}catch(e){setBundle(String(e))}}
  const location=[field('crop',t('workspace.crop'),'onion'),field('district',t('workspace.district'),'Faridpur'),field('upazila',t('workspace.upazila'),'Faridpur Sadar')]
  return <div className="staff-workspace"><PublicTools api={api}/>{reviewer&&<section className="content-card"><h2>{t('workspace.radar')}</h2><p>{t('workspace.caution')}</p>{radar.isPending?<p>{t('workspace.loading')}</p>:radar.isError?<p role="alert">{radar.error.message}</p>:<><p>{radar.data.calibration_status}</p>{radar.data.flags.length===0?<p>{t('workspace.clear')}</p>:radar.data.flags.map((f,i)=><article className="review-item" key={i}><strong>{str(f.type)}</strong><p>{str(f.explanation)}</p><small>{str(f.entity_id)}</small></article>)}</>}</section>}{reviewer&&<><section className="content-card"><h2>{t('workspace.cases')}</h2>{cases.isError?<p role="alert">{cases.error.message}</p>:cases.isPending?<p>{t('workspace.loading')}</p>:cases.data?.length?cases.data.map(c=><article className="review-item" key={str(c.id)}><strong>{str(c.title)} · {str(c.status)}</strong><p>{str(c.summary)}</p><small>{t('workspace.identifier')} {str(c.id)}</small><button className="button button-outline button-small" onClick={()=>void inspect(str(c.id))}>{t('workspace.package')}</button></article>):<p>{t('workspace.none')}</p>}{bundle&&<pre className="evidence-output">{bundle}</pre>}</section>{role==='moderator'&&<div className="workspace-grid"><Action api={api} title={t('workspace.open')} path="/moderation/cases" fields={[field('transaction_id',t('workspace.transaction')),{name:'source',label:t('workspace.source'),options:['dispute','radar','manual']},field('title',t('workspace.title')),field('summary',t('workspace.summary'))]}/><Action api={api} title={t('workspace.recordDecision')} path="/moderation/cases/:id/decision" fields={[idField(),{name:'decision',label:t('workspace.decision'),options:['upheld','dismissed','needs_more_information']},reasonField()]}/><Action api={api} title={t('workspace.add')} path="/moderation/cases/:id/evidence" fields={[idField(),field('description',t('workspace.description'))]}/><Action api={api} title={t('workspace.uphold')} path="/moderation/cases/:id/appeal/decision" fields={[idField(),reasonField()]} fixed={{upheld:true}}/><Action api={api} title={t('workspace.reject')} path="/moderation/cases/:id/appeal/decision" fields={[idField(),reasonField()]} fixed={{upheld:false}}/></div>}</>}{role==='admin'&&<div className="workspace-grid"><Action api={api} title={t('workspace.cost')} method="PUT" path="/admin/prices/cost-input" fields={[...location,field('cost_per_kg',t('workspace.perKg')),field('margin_rate',t('workspace.margin'),'0.1'),field('range_rate',t('workspace.range'),'0.05'),field('source_label',t('workspace.source'))]} fixed={{simulated:true}}/><Action api={api} title={t('workspace.observation')} path="/admin/prices/observations" fields={[...location,field('market',t('workspace.place')),field('price_per_kg',t('workspace.price')),field('source_label',t('workspace.source'))]} fixed={{simulated:true}}/><Action api={api} title={t('workspace.draft')} path="/knowledge/documents" fields={[field('title',t('workspace.title')),{name:'language',label:t('workspace.language'),options:['bn','en']},field('content',t('workspace.text')),field('source_label',t('workspace.name')),{name:'source_uri',label:t('workspace.url'),type:'url'}]} fixed={{synthetic:true}}/><Action api={api} title={t('workspace.publish')} path="/knowledge/documents/:id/publish" fields={[idField()]}/><Action api={api} title={t('workspace.expire')} path="/maintenance/transactions/expire-pending" fields={[]}/></div>}</div>
}
export function ParticipantTools({api}: {api:Api}) {
 const notifications=useQuery({refetchInterval:30000,queryKey:['notifications'],queryFn:()=>api<RecordData[]>('/notifications')})
 const client=useQueryClient()
 const [error,setError]=useState('')
 async function read(id:string){try{await api('/notifications/'+encodeURIComponent(id)+'/read',{method:'POST'});await client.invalidateQueries({queryKey:['notifications']})}catch(e){setError(String(e))}}
 return <div className="workspace-grid"><section className="content-card"><h2>{t('workspace.notifications')}</h2>{error&&<p role="alert">{error}</p>}{notifications.isError?<p role="alert">{notifications.error.message}</p>:notifications.isPending?<p>{t('workspace.loading')}</p>:notifications.data.length?notifications.data.map(n=><article className="review-item" key={str(n.id)}><strong>{str(n.title)}</strong><p>{str(n.message)}</p>{!n.read_at&&<button className="button button-outline button-small" onClick={()=>void read(str(n.id))}>{t('workspace.read')}</button>}</article>):<p>{t('workspace.empty')}</p>}</section><div><Action api={api} title={t('workspace.evidence')} path="/moderation/cases/:id/evidence" fields={[idField(),field('description',t('workspace.description'))]}/><Action api={api} title={t('workspace.appeal')} path="/moderation/cases/:id/appeal" fields={[idField(),reasonField()]}/></div></div>
}
