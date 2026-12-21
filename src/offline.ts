// Only explicitly allowed writes enter IndexedDB. No auth headers or audio.
type Job={ key:string; account:string; created:number; path:string; method:string; body?:string; voice:boolean; failed?:boolean }
const week=7*86400000
export const queueable=(path:string, method:string)=>
  (method==='POST' && (path==='/sales' || /^\/posts\/[a-f0-9-]+\/comments$/.test(path))) ||
  (['PUT','DELETE'].includes(method)&&/^\/posts\/[a-f0-9-]+\/like$/.test(path))

async function jobs<T>(run:(table:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    const db=indexedDB.open('market-outbox',1)
    db.onupgradeneeded=()=>db.result.createObjectStore('pending',{keyPath:'key'})
    db.onerror=()=>reject(db.error)
    db.onsuccess=()=>{
      const tx=db.result.transaction('pending','readwrite')
      const request=run(tx.objectStore('pending'))
      tx.oncomplete=()=>{db.result.close(); resolve(request.result)}
      tx.onabort=()=>{db.result.close(); reject(tx.error)}
    }
  })
}
export const announce=()=>window.dispatchEvent(new Event('queue-update'))
export async function pending(id:string){
  if(!id)return []
  const rows:Job[]=await jobs(s=>s.getAll())
  return rows.filter(row=>row.account===id).sort((a,b)=>a.created-b.created)
}
export async function clearPending(id:string){
  for(const job of await pending(id)) await jobs(s=>s.delete(job.key))
  announce()
}
export async function enqueue(id:string,path:string,init:RequestInit,key:string){
  if(!id||!queueable(path,init.method||''))throw Error('Offline')
  const job:Job={key,account:id,created:Date.now(),path,method:init.method!,voice:new Headers(init.headers).get('X-Input-Mode')==='voice',
    body:typeof init.body==='string'?init.body:undefined}
  await jobs(s=>s.put(job))
  announce()
}
export class ApiFailure extends Error {
  status:number
  constructor(message:string,status:number){super(message);this.status=status}
}
let syncing=false
export async function flush(id:string,send:(path:string,init:RequestInit)=>Promise<unknown>,active:()=>boolean) {
  if(!navigator.onLine || !id || syncing)return
  syncing=true
  try{
    const rows=await pending(id)
    for(const job of rows){
      if(!active()||!navigator.onLine)return
      if(Date.now()-job.created>week||!queueable(job.path,job.method)){
        await jobs(s=>s.delete(job.key))
        window.dispatchEvent(new Event('queue-expired'))
        continue
      }
      if(job.failed) continue
      try{
        await send(job.path,{method:job.method,body:job.body,headers:{
          'Idempotency-Key':job.key,'X-Offline-Queue':'1',...(job.voice?{'X-Input-Mode':'voice'}:{})
        }})
        await jobs(s=>s.delete(job.key))
        window.dispatchEvent(new Event('queue-sent'))
      }catch(e){
        if(!(e instanceof ApiFailure)||e.status>=500||[401,408,429].includes(e.status))break
        await jobs(s=>s.put({...job,failed:true}))
      }
    }
    if(rows.length)announce()
  }finally{syncing=false}
}
