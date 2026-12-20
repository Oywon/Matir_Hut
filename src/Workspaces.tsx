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
      setMessage('সংরক্ষিত / Saved' + (result?.id ? ' · ID: ' + str(result.id) : ''))
      await client.invalidateQueries()
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Request failed') }
    finally { setBusy(false) }
  }
  return <section className="content-card"><h2>{title}</h2><form className="form-stack" onSubmit={submit}>{fields.map(f => <label key={f.name}>{f.label}{f.options ? <select name={f.name} defaultValue={f.initial}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : <input name={f.name} type={f.type || 'text'} defaultValue={f.initial} required />}</label>)}<button className="button button-primary" disabled={busy}>{busy ? 'অপেক্ষা করুন…' : 'জমা দিন / Submit'}</button>{message && <p role="status">{message}</p>}</form></section>
}
const field = (name: string, label: string, initial?: string): Field => ({name,label,initial})
const id = field('id','Record ID')
const reason = field('reason','কারণ / Reason')
export function PublicTools({api}: {api: Api}) {
  const [question,setQuestion] = useState('')
  const [submitted,setSubmitted] = useState('')
  const summary = useQuery({queryKey:['public-summary'],queryFn:()=>api<{groups:RecordData[]; suppressed:boolean; source:string}>('/public/market-summary?district=Faridpur&crop=onion')})
  const answer = useQuery({queryKey:['assistant',submitted],queryFn:()=>api<{answer:string|null;message:string;citations:RecordData[]}>('/assistant/answer?question='+encodeURIComponent(submitted)),enabled:submitted.length>=2})
  return <div className="workspace-grid"><section className="content-card"><h2>বাজারের সারসংক্ষেপ / Market summary</h2>{summary.isPending ? <p>Loading…</p> : summary.isError ? <p role="alert">{summary.error.message}</p> : <><p>{summary.data.source}</p>{summary.data.suppressed ? <p>পর্যাপ্ত তথ্য নেই / Privacy threshold not met.</p> : summary.data.groups.map(g=><article key={str(g.upazila)}><h3>{str(g.upazila)}</h3><p>৳{str(g.average_price_per_kg)}/kg · {str(g.transaction_count_band)} sales · {str(g.total_quantity_band)} kg</p></article>)}</>}</section><section className="content-card"><h2>কৃষি সহায়ক / Source assistant</h2><form className="form-stack" onSubmit={e=>{e.preventDefault();setSubmitted(question.trim())}}><label>প্রশ্ন / Question<input value={question} onChange={e=>setQuestion(e.target.value)} minLength={2} maxLength={500} required/></label><button className="button button-primary">Search sources</button></form>{answer.isFetching && <p>Searching…</p>}{answer.isError && <p role="alert">{answer.error.message}</p>}{answer.data && <><p>{answer.data.answer || answer.data.message}</p>{answer.data.citations.map((c,i)=><article key={i}><strong>{str(c.title || c.source_label)}</strong><p>{str(c.excerpt)}</p><small>{str(c.source_uri)} {c.synthetic ? ' · Synthetic' : ''}</small></article>)}</>}</section></div>
}
export function StaffWorkspace({api,role}: {api:Api;role:string}) {
  const reviewer=role==='moderator'||role==='admin'
  const radar=useQuery({queryKey:['radar'],queryFn:()=>api<{flags:RecordData[];calibration_status:string}>('/moderation/radar'),enabled:reviewer})
  const cases=useQuery({queryKey:['cases'],queryFn:()=>api<RecordData[]>('/moderation/cases'),enabled:reviewer})
  const [bundle,setBundle]=useState('')
  async function inspect(caseId:string){try{setBundle(JSON.stringify(await api('/moderation/cases/'+encodeURIComponent(caseId)+'/evidence-package'),null,2))}catch(e){setBundle(String(e))}}
  const location=[field('crop','Crop','onion'),field('district','District','Faridpur'),field('upazila','Upazila','Faridpur Sadar')]
  return <div className="staff-workspace"><PublicTools api={api}/>{reviewer&&<section className="content-card"><h2>Radar · মানব পর্যালোচনা</h2><p>Screening only; not a finding of wrongdoing.</p>{radar.isPending?<p>Loading…</p>:radar.isError?<p role="alert">{radar.error.message}</p>:<><p>{radar.data.calibration_status}</p>{radar.data.flags.length===0?<p>No flags returned.</p>:radar.data.flags.map((f,i)=><article className="review-item" key={i}><strong>{str(f.type)}</strong><p>{str(f.explanation)}</p><small>{str(f.entity_id)}</small></article>)}</>}</section>}{reviewer&&<><section className="content-card"><h2>পর্যালোচনা / Cases</h2>{cases.isError?<p role="alert">{cases.error.message}</p>:cases.isPending?<p>Loading…</p>:cases.data?.length?cases.data.map(c=><article className="review-item" key={str(c.id)}><strong>{str(c.title)} · {str(c.status)}</strong><p>{str(c.summary)}</p><small>ID: {str(c.id)}</small><button className="button button-outline button-small" onClick={()=>void inspect(str(c.id))}>Evidence package</button></article>):<p>No cases.</p>}{bundle&&<pre className="evidence-output">{bundle}</pre>}</section>{role==='moderator'&&<div className="workspace-grid"><Action api={api} title="Open review" path="/moderation/cases" fields={[field('transaction_id','Transaction ID'),{name:'source',label:'Source',options:['dispute','radar','manual']},field('title','Title'),field('summary','Summary')]}/><Action api={api} title="Record decision" path="/moderation/cases/:id/decision" fields={[id,{name:'decision',label:'Decision',options:['upheld','dismissed','needs_more_information']},reason]}/><Action api={api} title="Add evidence" path="/moderation/cases/:id/evidence" fields={[id,field('description','Evidence description')]}/><Action api={api} title="Appeal decision · uphold" path="/moderation/cases/:id/appeal/decision" fields={[id,reason]} fixed={{upheld:true}}/><Action api={api} title="Appeal decision · dismiss" path="/moderation/cases/:id/appeal/decision" fields={[id,reason]} fixed={{upheld:false}}/></div>}</>}{role==='admin'&&<div className="workspace-grid"><Action api={api} title="Production cost input (simulated)" method="PUT" path="/admin/prices/cost-input" fields={[...location,field('cost_per_kg','Cost/kg'),field('margin_rate','Margin fraction','0.1'),field('range_rate','Range fraction','0.05'),field('source_label','Source')]} fixed={{simulated:true}}/><Action api={api} title="Market observation (simulated)" path="/admin/prices/observations" fields={[...location,field('market','Market'),field('price_per_kg','Price/kg'),field('source_label','Source')]} fixed={{simulated:true}}/><Action api={api} title="Knowledge draft" path="/knowledge/documents" fields={[field('title','Title'),{name:'language',label:'Language',options:['bn','en']},field('content','Source text'),field('source_label','Source name'),{name:'source_uri',label:'Source URL',type:'url'}]} fixed={{synthetic:true}}/><Action api={api} title="Publish reviewed source" path="/knowledge/documents/:id/publish" fields={[id]}/><Action api={api} title="Expire overdue sales" path="/maintenance/transactions/expire-pending" fields={[]}/></div>}</div>
}
export function ParticipantTools({api}: {api:Api}) {
 const notifications=useQuery({queryKey:['notifications'],queryFn:()=>api<RecordData[]>('/notifications')})
 const client=useQueryClient()
 const [error,setError]=useState('')
 async function read(id:string){try{await api('/notifications/'+encodeURIComponent(id)+'/read',{method:'POST'});await client.invalidateQueries({queryKey:['notifications']})}catch(e){setError(String(e))}}
 return <div className="workspace-grid"><section className="content-card"><h2>বিজ্ঞপ্তি / Notifications</h2>{error&&<p role="alert">{error}</p>}{notifications.isError?<p role="alert">{notifications.error.message}</p>:notifications.isPending?<p>Loading…</p>:notifications.data.length?notifications.data.map(n=><article className="review-item" key={str(n.id)}><strong>{str(n.title)}</strong><p>{str(n.message)}</p>{!n.read_at&&<button className="button button-outline button-small" onClick={()=>void read(str(n.id))}>Mark read</button>}</article>):<p>No notifications.</p>}</section><div><Action api={api} title="Submit case evidence" path="/moderation/cases/:id/evidence" fields={[id,field('description','Evidence description')]}/><Action api={api} title="Submit appeal" path="/moderation/cases/:id/appeal" fields={[id,reason]}/></div></div>
}
