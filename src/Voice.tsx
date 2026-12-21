import {useEffect, useRef, useState} from 'react'
import {useLocation, useNavigate, Link} from 'react-router-dom'
import {useQuery, useQueryClient} from '@tanstack/react-query'
import {Mic,Volume2, X, ArrowRight, Sprout, ClipboardList, CircleHelp, TrendingUp} from 'lucide-react'
import {language} from './i18n'
import {api,signedIn} from './session'
import {intent,type Values,type Command} from './parseVoice'
import './Voice.css'
import {dhakaDay,marketTime} from './marketTime'

type Recognition={
  lang:string;start:()=>void; abort:()=>void; onend:()=>void;onerror:()=>void
  onresult:(event:{results:{transcript:string;confidence:number}[][]})=>void
}
type SpeechWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition}
const browser=window as SpeechWindow
const Engine=browser.SpeechRecognition||browser.webkitSpeechRecognition
const tr=(bn:string,en:string)=>language()==='bn'?bn:en
const unknown=()=>tr('বুঝতে পারিনি। নিচের বোতাম ব্যবহার করুন।','Please choose a button or try again.')
const pricePath='/prices/fair-range?district=Faridpur&upazila=Faridpur%20Sadar&crop=onion'
type Price={minimum:string;maximum:string;updated_at:string;simulated:boolean;cachedAt?:string}
function speak(text:string){
  if(!('speechSynthesis' in window))return
  window.speechSynthesis.cancel()
  const utterance=new SpeechSynthesisUtterance(text.slice(0,1400))
  utterance.lang=language()==='bn'?'bn-BD':'en-US'
  window.speechSynthesis.speak(utterance)
}

function Sale({values,done}:{values:Values;done:(message:string)=>void}){
  const [step,setStep]=useState(0)
  const [place,setPlace]=useState('Faridpur Sadar')
  const [qty,setQty]=useState(values.kg?.toString()||'')
  const [price,setPrice]=useState(values.price?.toString()||'')
  const [unit,setUnit]=useState(1)
  const [per,setPer]=useState(values.clarify?'':'kg')
  const [buyer,setBuyer]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const cache=useQueryClient()
  const me=useQuery({queryKey:['me'],queryFn:()=>api<{role:string}>('/users/me'),enabled:signedIn(),retry:false})
  const buyers=useQuery({queryKey:['buyers'],queryFn:()=>api<{id:string;name:string}[]>('/buyers'),enabled:me.data?.role==='farmer'})
  const band=useQuery({queryKey:['fair-range',place],queryFn:()=>api<Price>(pricePath.replace('Faridpur%20Sadar',encodeURIComponent(place))),retry:false})
  const kg=Number((Number(qty)*unit).toFixed(3))
  const rate=Number((Number(price)/(per==='total'?kg:1)).toFixed(2))
  const selected=buyers.data?.find(b=>b.id===buyer)
  const valid=kg>0&&kg<100000&&rate>0&&rate<=10000&&!!per
  const [today]=useState(dhakaDay)
  const review=today+' · '+tr('পেঁয়াজ','Onion')+' · '+place+' · '+kg+' '+tr('কেজি','kg')+' × ৳'+rate+' · '+selected?.name+' · ৳'+(kg*rate).toFixed(2)
  const labels=[tr('পণ্য ও এলাকা','Crop and location'),tr('পরিমাণ ও দাম','Quantity and price'),tr('ক্রেতা','Buyer'),tr('মিলিয়ে নিন','Check the details')]
  async function submit(){
    if(!valid||!selected||busy||step!==3)return
    setBusy(true)
    try{
      const result=await api<{queued?:boolean}>('/sales',{method:'POST',headers:{'X-Input-Mode':'voice'},body:JSON.stringify({
        buyer_id:buyer,crop:'onion',district:'Faridpur',upazila:place,quantity_kg:String(kg),price_per_kg:rate.toFixed(2),
        sale_date:today
      })})
      if(!result.queued)void cache.invalidateQueries()
      done(result.queued?tr('পাঠানোর অপেক্ষায়','Waiting for connection'):tr('বিক্রি লেখা হয়েছে। ক্রেতার নিশ্চিতকরণের অপেক্ষায়।','Sale recorded. Waiting for buyer confirmation.'))
    }catch(e){setError((e as Error).message);setBusy(false)}
  }
  if(!signedIn())return <Link className="button button-primary" to="/login">{tr('কৃষক হিসেবে লগইন করুন','Sign in as a farmer')}</Link>
  if(me.isPending)return <p>…</p>
  if(me.data?.role!=='farmer')return <p>{tr('কেবল কৃষক বিক্রি লিখতে পারেন।','Only a farmer can record a sale.')}</p>
  return <div className="form-stack voice-sale">
    <h3>{step+1}/4 · {labels[step]}</h3>
    {step===0&&<><p>{tr('পেঁয়াজ · ফরিদপুর','Onion · Faridpur')}</p>
      <label>{tr('উপজেলা','Upazila')}<select value={place} onChange={e=>setPlace(e.target.value)}>
        <option value="Faridpur Sadar">{tr('ফরিদপুর সদর','Faridpur Sadar')}</option>
        <option value="Boalmari">{tr('বোয়ালমারী','Boalmari')}</option><option value="Nagarkanda">{tr('নগরকান্দা','Nagarkanda')}</option>
      </select></label></>}
    {step===1&&<>
      <label>{tr('পরিমাণ','Quantity')}<input type="number" value={qty} onChange={e=>setQty(e.target.value)}/></label>
      <label>{tr('একক','Unit')}<select value={unit} onChange={e=>setUnit(Number(e.target.value))}>
        <option value={1}>{tr('কেজি','kg')}</option><option value={1000}>{tr('টন','ton')}</option><option value={37.3242}>{tr('মণ','mon')}</option>
      </select></label>
      <label>{tr('দাম (টাকা)','Price (BDT)')}<input type="number" value={price} onChange={e=>setPrice(e.target.value)}/></label>
      <label>{tr('প্রতি কেজি না মোট দাম?','Per kg or total?')}<select value={per} onChange={e=>setPer(e.target.value)}>
        <option value="" disabled>{tr('বেছে নিন','Choose')}</option><option value="kg">{tr('প্রতি কেজি','Per kg')}</option><option value="total">{tr('মোট','Total')}</option>
      </select></label>
      {valid?<p>{kg} {tr('কেজি','kg')} · ৳{rate}/{tr('কেজি','kg')}</p>:<p>{tr('পরিমাণ ১ লক্ষ কেজির নিচে এবং প্রতি কেজি দাম ১–১০,০০০ টাকার মধ্যে দিন।','Use less than 100,000 kg and a positive rate up to ৳10,000/kg.')}</p>}
      {band.data&&<p>{band.data.simulated&&tr('নমুনা · ','Simulated · ')}{tr('হিসাব করা দাম','Calculated band')} ৳{band.data.minimum} – {band.data.maximum}
        {valid && rate<Number(band.data.minimum)&&<strong> · {tr('প্রতি টনে কম','Below band per ton')} ৳{((Number(band.data.minimum)-rate)*1000).toFixed(2)}</strong>}</p>}
    </>}
    {step===2&&<label>{tr('অনুমোদিত ক্রেতা','Approved buyer')}<select value={buyer} onChange={e=>setBuyer(e.target.value)}>
      <option disabled value="">{tr('ক্রেতা বেছে নিন','Choose a buyer')}</option>{buyers.data?.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
    </select>{buyers.data?.length===0&&tr('কোনো অনুমোদিত ক্রেতা নেই','No approved buyers')}</label>}
    {step===3&&<><p>{review}</p><button className="button button-outline" onClick={()=>speak(review)}><Volume2/>{tr('পড়ে শোনান','Read back')}</button>
      <button className="button button-primary" disabled={busy} onClick={submit}>{tr('নিশ্চিত করে বিক্রি লিখুন','Confirm and record sale')}</button></>}
    {error&&<p role="alert">{error}</p>}
    {step<3&&<button className="button button-primary" disabled={(step===1&&!valid)||(step===2&&!selected)} onClick={()=>setStep(step+1)}>{tr('পরবর্তী','Next')}<ArrowRight/></button>}
    {step>0&&<button disabled={busy} className="button button-outline" onClick={()=>setStep(step-1)}>{tr('পেছনে','Back')}</button>}
  </div>
}

export default function Voice(){
  const navigate=useNavigate()
  const route=useLocation()
  const panel=useRef<HTMLDialogElement>(null)
  const recorder=useRef<Recognition|null>(null)
  const [message,setMessage]=useState('')
  const [listening,setListening]=useState(false)
  const [value,setValue]=useState('')
  const [sale,setSale]=useState<Values>()
  const [simple,setSimple]=useState(localStorage.getItem('simple')==='yes')
  const [consent,setConsent]=useState(false)
  function stop(){
    if(recorder.current){recorder.current.abort();recorder.current=null}
    window.speechSynthesis?.cancel()
    setListening(false)
  }
  useEffect(()=>{panel.current?.close()},[route.pathname])
  useEffect(()=>{
    const start=()=>{setSale({});panel.current?.showModal()}
    window.addEventListener('start-sale',start)
    return ()=>window.removeEventListener('start-sale',start)
  },[])
  const actions:[Command,string,typeof Mic][]=[
    ['price',tr('আজকের দাম','Today’s price'),TrendingUp],['sale',tr('বিক্রি লিখো','Record a sale'),Sprout],
    ['lots',tr('আমার লট','My lots'),ClipboardList],['read',tr('পড়ে শোনাও','Read this page'),Volume2],['help',tr('সাহায্য','Help'),CircleHelp]]
  function say(text:string){setMessage(text);speak(text)}
  async function run(command:Command,values?:Values){
    setMessage('')
    try{
      if(command==='help')say(actions.map(a=>a[1]).join('। '))
      if(command==='read')say(document.querySelector('main')?.innerText||document.querySelector('h1')?.innerText||unknown())
      if(command==='price'){
        const p=await api<Price>(pricePath)
        const stamp=p.cachedAt||p.updated_at
        say(tr('ফরিদপুর সদর। ','Faridpur Sadar. ')+(p.simulated?tr('নমুনা দাম। ','Simulated. '):'')+
          p.minimum+tr(' থেকে ',' to ')+p.maximum+tr(' টাকা প্রতি কেজি। ',' taka per kg. ')+
          (stamp?marketTime(stamp).toLocaleDateString(language()+'-BD',{timeZone:'Asia/Dhaka'}):''))
      }
      if(command==='sale')setSale(values||{})
      if(command==='lots'){
        if(!signedIn()){navigate('/login');return}
        const rows=await api<{status:string}[]>('/transactions')
        const count=(s:string)=>rows.filter(r=>r.status===s).length
        say(tr('মোট বিক্রি ','Total sales ')+rows.length+tr('। অপেক্ষায় ','. Pending ')+count('pending')+tr('। নিশ্চিত ','. Confirmed ')+count('confirmed'))
      }
    }catch(e){setMessage((e as Error).message)}
  }
  function handle(text:string){
    setValue(text)
    const result=intent(text)
    if(!result)setMessage(unknown())
    else void run(result.command,result.values)
  }
  function listen(){
    if(!Engine||!consent||listening)return
    try{
      const r=new Engine()
      recorder.current=r
      r.lang=language()==='bn'?'bn-BD':'en-US'
      r.onresult=e=>{if(recorder.current===r)handle(e.results[0][0].transcript)}
      r.onerror=()=>setMessage(unknown())
      r.onend=()=>{setListening(false);recorder.current=null}
      r.start();setListening(true)
    }catch{setMessage(unknown());setListening(false)}
  }
  return <>
    <button className="voice-trigger" onClick={()=>panel.current?.showModal()}><Mic size={18}/>{tr('কথা বলুন','Voice')}</button>
    <dialog className={'voice-dialog'+(simple?' simple':'')} ref={panel} onClose={()=>{stop();setValue('');setMessage('');setSale(undefined);setConsent(false)}} aria-labelledby="voice-title">
      <header><h2 id="voice-title">{tr('সহজ সহায়তা','Voice & shortcuts')}</h2><button aria-label={tr('বন্ধ','Close')} onClick={()=>panel.current?.close()}><X/></button></header>
      {sale?<Sale values={sale} done={m=>{setSale(undefined);say(m)}}/>:<>
        <div className="voice-buttons">{actions.map(([c,label,Icon])=><button key={c} onClick={()=>void run(c)}><Icon size={22}/>{label}</button>)}</div>
        <label><input type="checkbox" checked={simple} onChange={e=>{setSimple(e.target.checked);localStorage.setItem('simple',e.target.checked?'yes':'no')}}/>{tr('বড় বোতাম','Large buttons')}</label>
        {Engine?<><label><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)stop()}}/>{tr('মাইক্রোফোন ব্যবহারে সম্মত। ব্রাউজার অডিও বাইরে পাঠাতে পারে। এই অ্যাপ অডিও রাখে না।','Allow speech recognition. The browser may send audio to its provider. This app stores no audio.')}</label>
          <button className="button button-primary voice-start" onClick={listening?stop:listen} disabled={!consent}><Mic/>{listening?tr('থামুন','Stop'):tr('বলুন · পরীক্ষামূলক','Speak · Beta')}</button></>:<p>{tr('এই ব্রাউজারে ভয়েস ইনপুট নেই। বোতাম বা লেখা ব্যবহার করুন।','Voice input unavailable. Tap a button or type instead.')}</p>}
        <form className="form-stack" onSubmit={e=>{e.preventDefault();handle(value)}}>
          <label>{tr('কমান্ড লিখুন','Type a command')}<input maxLength={180} placeholder="বিক্রি লিখো ৩ টন ২৮ টাকা" value={value} onChange={e=>setValue(e.target.value)}/></label>
          <button className="button button-outline">{tr('দেখুন','Preview')}</button>
        </form>
        {message&&<p role="status">{message}</p>}
      </>}
    </dialog>
  </>
}
