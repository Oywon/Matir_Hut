import {useEffect,useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {language} from './i18n'
import {api, accountId, signedIn} from './session'
import {clearPending,flush,pending} from './offline'

type Prompt=Event&{prompt:()=>Promise<void>}
const tr=(bn:string,en:string)=>language()==='bn'?bn:en
let install:Prompt|undefined
if(typeof window!=='undefined'){
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e as Prompt; window.dispatchEvent(new Event('can-install'))})
  window.addEventListener('pagehide',()=>localStorage.setItem('visited','yes'))
}
if(import.meta.env.PROD && 'serviceWorker' in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
      function notify(){if(reg.active && reg.waiting && reg.active!==reg.waiting)window.dispatchEvent(new CustomEvent('ready-update',{detail:reg.waiting}))}
      notify()
      reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',notify))
    }).catch(()=>{})
  },{once:true})
}

export function Connectivity(){
  const cache=useQueryClient()
  const [offline,setOffline]=useState(!navigator.onLine)
  const [count,setCount]=useState(0)
  const [failed,setFailed]=useState(false)
  const [expired,setExpired]=useState(false)
  const [update,setUpdate]=useState<ServiceWorker>()
  const [prompt,setPrompt]=useState(false)
  useEffect(()=>{
    const refresh=async()=>{
      const id=accountId()
      const list=await pending(id).catch(()=>[])
      if(id!==accountId())return
      setCount(list.length)
      setFailed(list.some(row=>row.failed))
    }
    const retry=async()=>{
      const id=accountId()
      if(id)await flush(id,api,()=>id===accountId()).catch(()=>{})
    }
    const online=()=>{
      setOffline(false)
      if(signedIn() && !accountId())void api('/users/me').catch(()=>{})
      else void retry()
    }
    const lost=()=>setOffline(true)
    const sent=()=>void cache.invalidateQueries()
    const dropped=()=>setExpired(true)
    const ready=(e:Event)=>setUpdate((e as CustomEvent).detail)
    const show=()=>setPrompt(!!install && !!localStorage.getItem('visited') && !localStorage.getItem('hide-install'))
    const auth=()=>{void refresh();void retry()}
    const handlers:Record<string,EventListener>={'online':online,'offline':lost,'queue-update':refresh,'queue-sent':sent,
      'queue-expired':dropped,'ready-update':ready,'can-install':show,'account-ready':auth}
    for(const [k,v] of Object.entries(handlers))window.addEventListener(k,v)
    const timer=window.setInterval(()=>void retry(),30000)
    if(navigator.onLine && signedIn() && !accountId() && location.pathname!=='/app')void api('/users/me').catch(()=>{})
    show()
    void refresh()
    return ()=>{
      for(const [k,v] of Object.entries(handlers))window.removeEventListener(k,v)
      clearInterval(timer)
    }
  },[cache])
  if(!offline&&!count&&!expired&&!update&&!prompt)return null
  return <div className="connection" role="status">
    {offline&&<span>{tr('অফলাইন। সংরক্ষিত বাজারদর পুরোনো হতে পারে।','Offline. Saved prices may be out of date.')}</span>}
    {count>0&&<span>{count} · {failed?tr('পাঠানো যায়নি। মুছে সঠিক তথ্য আবার দিন।','Delivery failed. Discard and enter the details again.'):tr('এই ডিভাইসে অপেক্ষায়। সংযোগ ফিরলে পাঠানো হবে।','Saved on this device. Will send when connected.')}
      <button onClick={()=>{if(confirm(tr('অপেক্ষায় থাকা সব তথ্য মুছবেন?', 'Discard all pending changes?')))void clearPending(accountId())}}>{tr('মুছুন','Discard')}</button></span>}
    {expired&&<span>{tr('সাত দিন আগের তথ্য মুছে গেছে।','Pending items older than seven days expired.')}<button onClick={()=>setExpired(false)}>OK</button></span>}
    {update&&<button onClick={()=>{navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});update.postMessage('activate')}}>{tr('নতুন সংস্করণ চালু করুন','Refresh to update')}</button>}
    {prompt&&<><button onClick={()=>{void install?.prompt();setPrompt(false)}}>{tr('অ্যাপ ইনস্টল করুন','Install app')}</button>
      <button onClick={()=>{localStorage.setItem('hide-install','yes');setPrompt(false)}}>{tr('এখন নয়','Dismiss')}</button></>}
  </div>
}
