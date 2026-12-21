import {useEffect, useRef, useState} from 'react'
import type {FormEvent} from 'react'
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'
import {Link, useSearchParams} from 'react-router-dom'
import {ArrowLeft, Bookmark, Flag, Heart, ImagePlus, MessageCircle, PencilLine, Share2, ShieldCheck} from 'lucide-react'
import {api, signedIn} from './session'
import {apiBase} from './config/brand'
import {language} from './i18n'
import './Community.css'

type Item = {
  id:string; category:string; title:string; body:string; photos:string[]; created:string; handle:string
  likes:number; state?:string; matches?:string[]; reports?:string[]; reason?:string; appealed?:boolean
  parent?:string; post?:string; chip?:{low:string;high:string;at:string;simulated:boolean;place:string}
}
const tr=(bn:string,en:string)=>language()==='bn'?bn:en
const categories = () => ({
  farming:tr('চাষাবাদ','Farming'),storage:tr('সংরক্ষণ','Storage'),market_day:tr('হাটের দিন','Market day'),
  weather:tr('আবহাওয়া','Weather'),questions:tr('প্রশ্ন','Questions'),tips:tr('পরামর্শ','Tips'),
})
const states = () => ({
  held:tr('যাচাই চলছে','In review'),published:tr('প্রকাশিত','Published'),removed:tr('সরানো হয়েছে','Removed'),
  appealed:tr('আপিল করা হয়েছে','Appealed'),edit_requested:tr('সম্পাদনা প্রয়োজন','Edit requested')
})
const category = (key:string)=>categories()[key as keyof ReturnType<typeof categories>]
const primary='button button-primary'
const outline='button button-outline button-small'
const disclaimer=()=>tr('ব্যক্তিগত অভিজ্ঞতা • প্রমাণ নয়','Experience, not evidence')
function Content({body}:{body:string}) {
  return <div className="post-body">{body.split('\n').map((line,i)=><p key={i}>{line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((s,j)=>
    s.startsWith('**') && s.endsWith('**')?<strong key={j}>{s.slice(2,-2)}</strong>:s.startsWith('*') && s.endsWith('*')?<em key={j}>{s.slice(1,-1)}</em>:s)}</p>)}</div>
}
function ReviewPhoto({id}:{id:string}) {
  const image=useRef<HTMLImageElement>(null)
  const blob=useQuery({queryKey:['review-photo',id],queryFn:()=>api<Blob>('/moderation/community/photos/'+id)})
  useEffect(()=>{
    if(!blob.data || !image.current) return
    const url=URL.createObjectURL(blob.data)
    image.current.src=url
    return ()=>URL.revokeObjectURL(url)
  },[blob.data])
  return blob.isError?<p role="alert">{blob.error.message}</p>:<img ref={image} alt={tr('যাচাইয়ের ছবি','Photo for review')}/>
}

function useAction() {
  const cache=useQueryClient()
  return useMutation({
    networkMode:"always",
    mutationFn:({path,method='POST',data}:{path:string;method?:string;data?:object})=>api(path,{method,body:JSON.stringify(data)}),
    onSuccess:()=>{if(navigator.onLine)void cache.invalidateQueries({queryKey:['community']})}
  })
}

function Report({id}:{id:string}) {
  const action=useAction()
  if(action.isSuccess) return <small role="status">{tr('রিপোর্ট পাঠানো হয়েছে','Report submitted')}</small>
  return <details><summary><Flag size={15}/>{tr('রিপোর্ট','Report')}</summary>
    <form onSubmit={e=>{e.preventDefault();action.mutate({path:'/reports',data:{id,reason:new FormData(e.currentTarget).get('reason')}})}}>
      <select aria-label={tr('কারণ','Reason')} name="reason">
        <option value="privacy">{tr('ব্যক্তিগত তথ্য','Personal information')}</option>
        <option value="spam">{tr('স্প্যাম','Spam')}</option>
        <option value="harm">{tr('ক্ষতিকর লেখা','Harmful content')}</option>
        <option value="misleading">{tr('বিভ্রান্তিকর','Misleading')}</option>
      </select>
      <button className={outline} disabled={action.isPending}>{tr('পাঠান','Send')}</button>
    </form>{action.error&&<p role="alert">{action.error.message}</p>}</details>
}

function Comments({id,member}:{id:string;member:boolean}) {
  const [parent,setParent]=useState<Item>()
  const list=useQuery({queryKey:['community','comments',id],queryFn:()=>api<Item[]>('/posts/'+id+'/comments')})
  const action=useAction()
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form=e.currentTarget
    action.mutate({path:'/posts/'+id+'/comments',data:{body:new FormData(form).get('body'),parent:parent?.id}},
      {onSuccess:()=>{form.reset();setParent(undefined)}})
  }
  return <div className="comments">
    {list.error&&<p role="alert">{list.error.message}</p>}
    {list.data?.map(c=><div key={c.id} className={c.parent?'reply':''}>
      <strong>@{c.handle}</strong>{c.parent&&' ↳ @'+list.data.find(p=>p.id===c.parent)?.handle}
      <Content body={c.body}/>
      {member&&<div className="post-controls">
        {!c.parent&&<button onClick={()=>setParent(c)}>{tr('উত্তর দিন','Reply')}</button>}<Report id={c.id}/>
      </div>}
    </div>)}
    {member?<form className="form-stack" onSubmit={submit}>
      {parent&&<button type="button" onClick={()=>setParent(undefined)}>↳ @{parent.handle} ×</button>}
      <label>{tr('মন্তব্য লিখুন','Add a comment')}<textarea name="body" required minLength={2} maxLength={1200}/></label>
      <button className={outline} disabled={action.isPending}>{tr('মন্তব্য পাঠান','Send comment')}</button>
      {action.isSuccess&&<p role="status">{tr('জমা হয়েছে। যাচাই প্রয়োজন হলে প্রকাশে সময় লাগতে পারে।','Submitted. Some comments require review.')}</p>}
      {action.error&&<p role="alert">{action.error.message}</p>}
    </form>:<Link to="/login">{tr('মন্তব্য করতে লগইন করুন','Sign in to comment')}</Link>}
  </div>
}

function Article({item:e,mode,member,liked,edit}:{item:Item;mode:string;member:boolean;liked:boolean;edit:(item:Item)=>void}) {
  const [comments,setComments]=useState(false)
  const [share,setShare]=useState(false)
  const action=useAction()
  const path='/posts/'+e.id
  const url=new URL(apiBase+'/share/blog/'+e.id,location.origin).href
  const review=mode==='review'
  const mine=mode==='mine'
  return <article className="content-card post-card">
    <div className="post-meta"><strong>@{e.handle}</strong><time>{new Date(e.created).toLocaleDateString(language()+'-BD',{dateStyle:'medium'})}</time>
      <span>{category(e.category)||tr('মন্তব্য','Comment')}</span></div>
    {e.title&&<h2>{e.title}</h2>}<Content body={e.body}/>
    {e.chip&&<div className="chip-band">{tr('হিসাব করা দাম','Calculated band')} · {e.chip.place} · ৳{e.chip.low}–{e.chip.high} / {tr('কেজি','kg')} · {new Date(e.chip.at).toLocaleDateString(language()+'-BD')} {e.chip.simulated&&tr('নমুনা','Simulated')}</div>}
    <div className="post-photos">{e.photos.map(id=>review?<ReviewPhoto key={id} id={id}/>:(!mine||e.state==='published')&&
      <a key={id} href={apiBase+'/media/photos/'+id} target="_blank" rel="noreferrer"><img loading="lazy" src={apiBase+'/media/photos/'+id+'?thumb=true'} alt={e.title}/></a>)}</div>
    <small>{disclaimer()}</small>
    {e.state&&<p className="review-state">{states()[e.state as keyof ReturnType<typeof states>]} · {[e.reason,...e.reports||[]].filter(Boolean).join(', ')}</p>}
    <div className="post-controls">
      {review?<form className="post-controls" onSubmit={event=>{
        event.preventDefault()
        const data=new FormData(event.currentTarget)
        action.mutate({path:'/moderation/community/'+e.id+'/decision',data:Object.fromEntries(data)})
      }}>
        <select aria-label={tr('সিদ্ধান্ত','Decision')} name="action" required defaultValue="">
          <option value="" disabled>{tr('সিদ্ধান্ত','Decision')}</option>
          {!e.matches?.length&&<option value="approve">{tr('প্রকাশ করুন','Publish')}</option>}
          {!e.post&&<option value="request_edit">{tr('সংশোধন চান','Request edit')}</option>}
          <option value="remove">{tr('সরান','Remove')}</option>
        </select>
        <select name="reason" aria-label={tr('কারণ','Reason')}><option value="policy">{tr('নীতিমালা','Policy')}</option>
          <option value="privacy">{tr('গোপনীয়তা','Privacy')}</option><option value="cleared">{tr('যাচাই সম্পন্ন','Checked')}</option>
          <option value="spam">{tr('স্প্যাম','Spam')}</option></select>
        <button className={primary} disabled={action.isPending}>{tr('নিশ্চিত করুন','Confirm')}</button>
      </form>:mine?<>
        {!e.post&&!['removed','appealed'].includes(e.state||'')&&<button onClick={()=>edit(e)}>{tr('সম্পাদনা','Edit')}</button>}
        {e.state==='removed'&&!e.appealed&&<button onClick={()=>action.mutate({path:path+'/appeal'})}>{tr('আপিল','Appeal')}</button>}
        <button onClick={()=>{if(confirm(tr('স্থায়ীভাবে মুছবেন?', 'Delete permanently?'))) action.mutate({path,method:'DELETE'})}}>{tr('মুছুন','Delete')}</button>
      </>:<>
        <button aria-pressed={liked} disabled={!member||action.isPending} onClick={()=>action.mutate({path:path+'/like',method:liked?'DELETE':'PUT'})}>
          <Heart size={17} fill={liked?'currentColor':'none'}/>{tr('পছন্দ','Like')} · {e.likes}</button>
        <button aria-expanded={comments} onClick={()=>setComments(!comments)}><MessageCircle size={17}/>{tr('মন্তব্য','Comments')}</button>
        <button onClick={()=>setShare(!share)}><Share2 size={17}/>{tr('শেয়ার','Share')}</button>
        {member&&<Report id={e.id}/>}
      </>}
    </div>
    {share&&<input aria-label={tr('লিংক কপি করুন','Copy link')} onFocus={event=>event.currentTarget.select()} readOnly value={url}/>}
    {action.error&&<p role="alert">{action.error.message}</p>}
    {comments&&<Comments id={e.id} member={member}/>}
  </article>
}

function Composer({item,done}:{item?:Item;done:(saved:boolean)=>void}) {
  const [kept,setKept]=useState(item?.photos||[])
  const [key]=useState(()=>crypto.randomUUID())
  const [uploaded]=useState(()=>new WeakMap<File,string>())
  const upload=useMutation({mutationFn:async(form:FormData)=>{
    const photos=[...kept]
    const files=form.getAll('photos').filter((v):v is File=>v instanceof File && v.size>0)
    if(files.length+photos.length>4||files.some(f=>f.size>5242880)) throw Error(tr('সর্বোচ্চ ৪টি ছবি, প্রতিটি ৫ এমবি।','Up to four images of 5 MB each.'))
    for(const file of files){
      let id=uploaded.get(file)
      if(!id){
        const body=new FormData()
        body.append('file',file)
        id=(await api<{id:string}>('/media/photos',{method:'POST',body})).id
        uploaded.set(file,id)
      }
      photos.push(id)
    }
    return api('/posts'+(item?'/'+item.id:''),{method:item?'PATCH':'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({
      title:form.get('title'),body:form.get('body'),category:form.get('category'),include_price:form.has('price'),
      district_id:form.has('price')?'Faridpur':null,photos
    })})
  },onSuccess:()=>done(true)})
  return <form className="content-card form-stack composer" onSubmit={e=>{e.preventDefault();upload.mutate(new FormData(e.currentTarget))}}>
    <h2>{tr('অভিজ্ঞতা লিখুন','Share an experience')}</h2>
    <p>{tr('নাম, ফোন নম্বর বা কারও বিরুদ্ধে অভিযোগ লিখবেন না। প্রথম দুটি পোস্ট ও ছবিসহ সব পোস্ট প্রকাশের আগে যাচাই করা হয়।','Leave out names, contact details and accusations. The first two posts and all photos go to review.')}</p>
    <label>{tr('বিষয়','Topic')}<select name="category" defaultValue={item?.category}>{Object.entries(categories()).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
    <label>{tr('শিরোনাম','Title')}<input name="title" required minLength={3} maxLength={140} defaultValue={item?.title}/></label>
    <label>{tr('আপনার অভিজ্ঞতা','Your experience')}<textarea rows={6} name="body" required minLength={2} maxLength={5000} defaultValue={item?.body}/></label>
    {kept.length>0&&<button type="button" className={outline} onClick={()=>setKept([])}>{tr('আগের ছবি বাদ দিন','Remove existing photos')} ({kept.length})</button>}
    <label><ImagePlus size={17}/>{tr('ছবি • সর্বোচ্চ ৪টি','Photos • up to four')}<input type="file" name="photos" multiple accept="image/png,image/jpeg,image/webp"/></label>
    <label className="attach-price"><input type="checkbox" name="price" defaultChecked={!!item?.chip}/>{tr('ফরিদপুর সদরের হিসাব করা দাম যুক্ত করুন','Attach the calculated Faridpur Sadar price')}</label>
    <button className={primary} disabled={upload.isPending}>{tr('জমা দিন','Submit')}</button>
    <button className={outline} type="button" onClick={()=>done(false)}>{tr('বাতিল','Cancel')}</button>
    {upload.error&&<p role="alert">{upload.error.message}</p>}
  </form>
}

export default function Community() {
  const [search,setSearch]=useSearchParams()
  const detail=search.get('post')
  const [mode,setMode]=useState('all')
  const [edit,setEdit]=useState<Item>()
  const [cursor,setCursor]=useState('')
  const [filter,setFilter]=useState('')
  const cache=useQueryClient()
  const me=useQuery({queryKey:['me'],queryFn:()=>api<{role:string}>('/users/me'),enabled:signedIn(),retry:false})
  const member=!!me.data
  const privileged=['admin','moderator'].includes(me.data?.role||'')
  const likes=useQuery({queryKey:['community','likes'],queryFn:()=>api<string[]>('/me/likes'),enabled:member})
  const list=useQuery({queryKey:['community',mode,filter,cursor,detail],enabled:mode!=='write',retry:false,queryFn:async()=>{
    if(mode==='review'||mode==='mine') return {items:await api<Item[]>(mode==='review'?'/moderation/community':'/me/posts'),next:null}
    if(detail) return {items:[await api<Item>('/posts/'+encodeURIComponent(detail))],next:null}
    const q=new URLSearchParams()
    if(filter)q.set('category',filter)
    if(cursor)q.set('cursor',cursor)
    return api<{items:Item[];next:string|null}>('/posts?'+q)
  }})
  function show(next:string,item?:Item){
    setSearch({});setCursor('');setEdit(item);setMode(next)
    window.scrollTo(0,0)
  }
  return <main className="container community">
    <div className="community-head"><div><span className="eyebrow plain">{disclaimer()}</span>
      <h1>{tr('কৃষকের আড্ডা','Community')}</h1></div>
      {member?<button className={primary} onClick={()=>show('write')}><PencilLine size={18}/>{tr('লিখুন','Write a post')}</button>:
        <Link className={primary} to="/login">{tr('লিখতে লগইন করুন','Sign in to write')}</Link>}
    </div>
    <div className="community-layout"><aside>
      <nav aria-label={tr('কমিউনিটি','Community')}>
        <button onClick={()=>show('all')} aria-pressed={mode==='all'}><MessageCircle size={18}/>{tr('সব লেখা','All posts')}</button>
        {member&&<button onClick={()=>show('mine')} aria-pressed={mode==='mine'}><Bookmark size={18}/>{tr('আমার লেখা','My posts')}</button>}
        {privileged&&<button onClick={()=>show('review')} aria-pressed={mode==='review'}><ShieldCheck size={18}/>{tr('যাচাই','Review')}</button>}
      </nav>
      <Link to="/content-policy">{tr('লেখার নিয়ম','Posting rules')}</Link>
    </aside>
    <section>
      {mode==='write'?<Composer key={edit?.id} item={edit} done={saved=>{void cache.invalidateQueries({queryKey:['community']});show(saved?'mine':'all')}}/>:<>
        {mode==='all'&&!detail&&<div className="category-row">{[['',tr('সব','All')],...Object.entries(categories())].map(([k,v])=>
          <button key={k} aria-pressed={filter===k} onClick={()=>{setFilter(k);setCursor('')}}>{v}</button>)}</div>}
        {(cursor||detail)&&<button className={outline} onClick={()=>show('all')}><ArrowLeft size={16}/>{tr('প্রথম পাতায়','First page')}</button>}
        {list.isPending?<p role="status">{tr('লোড হচ্ছে…','Loading…')}</p>:list.error?<p role="alert">{list.error.message}</p>:
          list.data.items.length?list.data.items.map(item=><Article item={item} key={item.id} member={member} liked={!!likes.data?.includes(item.id)} mode={mode} edit={i=>show('write',i)}/>):
          <div className="content-card empty-community"><MessageCircle size={32}/><h2>{tr('এখানে এখনও কোনো লেখা নেই','No posts here yet')}</h2>
            <p>{tr('চাষ, সংরক্ষণ বা হাটের দিনের কোনো অভিজ্ঞতা দিয়ে শুরু করুন।','Start with something you learned on the farm, in storage or at the market.')}</p></div>}
        {list.data?.next&&<button className={outline} onClick={()=>{setCursor(list.data.next!);window.scrollTo(0,0)}}>{tr('পরের পাতা','Next page')}</button>}
      </>}
    </section></div>
  </main>
}
