import words from './voice-words.json'
export type Values={kg?:number;price?:number;clarify?:boolean;value?:number}
export type Command='price'|'sale'|'lots'|'read'|'help'
const numbers=new Map(words.map((w,i)=>[w.normalize(),i]))
const scale:Record<string,number>={'শ':100,'হাজার':1000,'লাখ':100000,'কোটি':10000000}
const fraction:Record<string,number>={'সাড়ে':0.5,'সওয়া':0.25,'পৌনে':-0.25}
const unit:Record<string,number>={'কেজি':1,'টন':1000,'মণ':37.3242}
const clean=(s:string)=>s.normalize().trim().toLowerCase().replace(/[০-৯]/g,d=>String(d.charCodeAt(0)-0x9e6))
  .replace(/[।?!,]+$/,'').replace(/\s+/g,' ')
function numeric(s:string):number{
  if(s==='দেড়'.normalize())return 1.5
  if(s==='আড়াই'.normalize())return 2.5
  return /^\d+(?:\.\d+)?$/.test(s)?Number(s):numbers.get(s)??NaN
}
function amount(input:string):number{
  const s=input.trim().replace(/(\S+)শ(?:ো|ত)?(?=\s|$)/g,(word,first)=>numbers.has(word)?word:first+' শ')
  if(!s)return NaN
  const parts=s.split(' ')
  const f=Object.entries(fraction).find(([k])=>k.normalize()===parts[0])
  if(f)parts.shift()
  let sum=0,last=Infinity,part:number|undefined
  for(let i=0;i<parts.length;i++){
    const word=parts[i]
    if(word==='দশমিক'){
      if(part===undefined||!Number.isInteger(part)||!parts[i+1]||f)return NaN
      const decimals=parts.slice(i+1).map(numeric)
      if(!decimals.every(n=>Number.isInteger(n)&&n>=0&&n<10))return NaN
      part+=Number('0.'+decimals.join(''))
      break
    }
    const factor=scale[word]
    if(factor){
      if(part===undefined||part<=0||factor>=last)return NaN
      sum+=factor*part
      part=undefined
      last=factor
    }else{
      if(part!==undefined)return NaN
      part=numeric(word)
      if(!Number.isFinite(part)||part>=last)return NaN
    }
  }
  const total=sum+(part??0)+(f?.[1]??0)
  return total>0&&total<1e12&&(!f||parts.length===1)?total:NaN
}
export function parseQuantityPrice(raw:string):Values|null{
  const text=clean(raw).replace(/(\d)(?=কেজি|টন|মণ|টাকা|kg|ton|taka)/g,'$1 ')
    .replace(/\bkg\b/g,'কেজি').replace(/\bton\b/g,'টন').replace(/\btaka\b/g,'টাকা')
  const per=text.includes('প্রতি কেজি')
  const phrase=text.replace('প্রতি কেজি','').trim().replace(/\s+/g,' ')
  if(!phrase||phrase.length>180|| (per&&!phrase.includes('টাকা')))return null
  let rest=phrase
  const result:Values={}
  const weight=/^(.+?) (কেজি|টন|মণ)(?: |$)/.exec(rest)
  if(weight){
    const kg=amount(weight[1])*unit[weight[2]]
    if(!Number.isFinite(kg))return null
    result.kg=Number(kg.toFixed(6))
    rest=rest.slice(weight[0].length)
  }
  if(!rest)return result
  const cost=/^(.+) টাকা(?: (.+) পয়সা)?$/u.exec(rest)
  if(cost){
    const coins=cost[2]?amount(cost[2]):0
    const price=amount(cost[1])+coins/100
    if(!Number.isFinite(price)||!Number.isInteger(coins)||coins>=100)return null
    result.price=Number(price.toFixed(6))
    if(!per&&(weight||price>=1000))result.clarify=true
    return result
  }
  const value=amount(rest)
  return !weight&&Number.isFinite(value)?{value}:null
}

export function intent(raw:string):{command:Command; values?:Values}|null{
  const text=clean(raw)
  const phrases:Record<Command,string[]>={
    price:['আজকের দাম','দাম কত','পেঁয়াজের দাম','today’s price','price'],
    lots:['আমার লট','আমার বিক্রি','my lots'],read:['পড়ে শোনাও','পড়ে শোনান','read this page'],
    help:['সাহায্য','সহায়তা','help'],sale:['বিক্রি লিখো','বিক্রি করব','বিক্রি লিখুন','record a sale']
  }
  for(const cmd of Object.keys(phrases) as Command[]){
    for(const item of phrases[cmd]){
      const prefix=clean(item)
      if(text===prefix)return {command:cmd}
      if(cmd==='sale'&&text.startsWith(prefix+' ')){
        const values=parseQuantityPrice(text.slice(prefix.length))
        return values&&!values.value?{command:cmd,values}:null
      }
    }
  }
  return null
}
