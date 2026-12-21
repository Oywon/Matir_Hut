import {useQuery} from '@tanstack/react-query'
import {Link} from 'react-router-dom'
import {useState} from 'react'
import {language} from './i18n'
import {api} from './session'
import {dhakaDay} from './marketTime'

const tr=(bn:string,en:string)=>language()==='bn'?bn:en
type Action={key:string;route:string;params:{count?:number;id?:string}}
type Summary={steps:Record<string,{at:string;role:string}>;verified:boolean;status:string;remaining:number|null}

export function NextAction(){
  const [viewed]=useState(()=>sessionStorage.getItem('price-viewed')===dhakaDay())
  const {data}=useQuery({queryKey:['next-action',viewed],queryFn:()=>api<Action>('/me/next-action?viewed='+viewed),refetchInterval:60000})
  const messages:Record<string,string>={
    view_price:tr('আজকের দাম দেখুন','Check today’s price'),
    record_sale:tr('ধাপে ধাপে বিক্রি লিখুন','Record a sale step by step'),
    nudge_buyer:tr('এক দিন পার হয়েছে। ক্রেতাকে বিক্রি যাচাই করতে মনে করিয়ে দিন।','A sale has waited over a day. Remind the buyer to review it.'),
    review_price:tr('সাম্প্রতিক বিক্রির দাম বর্তমান হিসাবের চেয়ে কম। তুলনা করুন।','Compare a recent sale below the current range.'),
    await_approval:tr('ক্রেতা অনুমোদনের অবস্থা দেখুন।','Check your buyer approval status.'),
    confirm_sale:tr('সবচেয়ে পুরোনো বিক্রিটি আগে যাচাই করুন','Review the oldest pending sale'),
    declare_stock:tr('নিশ্চিত লটের মজুত ঘোষণা করুন','Declare stock for your confirmed lot'),
    review_stock:tr('ছাড়ার তারিখ হয়েছে। অবশিষ্ট মজুত মিলিয়ে নিন।','Check the balance of a lot due for release.'),
    review_cases:tr('খোলা অভিযোগ যাচাই করুন','Review open cases'),
    review_approvals:tr('ক্রেতার আবেদন যাচাই করুন','Review buyer applications'),
    review_posts:tr('অপেক্ষমাণ লেখা যাচাই করুন','Review held posts'),
    view_district_prices:tr('এলাকার দাম দেখুন','Check area prices'),
    view_summary:tr('প্রকাশযোগ্য সারসংক্ষেপ দেখুন','Review the public summary'),
    clear:tr('এখন জরুরি কোনো কাজ নেই।','No urgent task right now.')
  }
  if(!data?.key||!messages[data.key])return null
  const label=messages[data.key]+(data.params.count?' · '+data.params.count:'')
  const target=data.params.id
  return <aside className="action-tip"><strong>{tr('পরের কাজ','Next step')}</strong>
    {data.route==='/market'||data.route==='/community'?<Link to={data.route}>{label}</Link>:
    data.key==='record_sale'?<button onClick={()=>window.dispatchEvent(new Event('start-sale'))}>{label}</button>:
    target?<a href={'#'+data.key+'-'+target}>{label}</a>:<span>{label}</span>}</aside>
}

export function Timeline({id}:{id:string}){
  const [open,setOpen]=useState(false)
  const {data,error}=useQuery({queryKey:['progress',id],queryFn:()=>api<Summary>('/transactions/'+id+'/progress'),enabled:open,refetchInterval:30000})
  const disputed=data?.status==='disputed'
  const steps=[
    ['submitted',tr('বিক্রি লেখা হয়েছে','Recorded')],
    disputed?['buyer_disputed',tr('ক্রেতার আপত্তি','Disputed')]:['buyer_confirmed',tr('ক্রেতার সম্মতি','Buyer confirmed')],
    ['inventory_declared',tr('মজুত ঘোষণা','Stock declared')],
    ['stock_release',tr('সর্বশেষ পণ্য ছাড়া','Latest release')]
  ]
  return <details className="sale-steps" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{tr('ধাপ দেখুন','Track sale')}</summary>
    {error?<p role="alert">{error.message}</p>:data?<><ol>{steps.map(([key,label])=>{
      const item=data.steps[key]
      return <li key={key} className={item?'recorded':''}>{label}
        {item&&<small>{item.role==='farmer'?tr('কৃষক','Farmer'):item.role==='buyer'?tr('ক্রেতা','Buyer'):''} · {new Date(item.at).toLocaleString(language()+'-BD',{timeZone:'Asia/Dhaka'})}</small>}
      </li>
    })}</ol>
    {data.remaining!==null&&<p>{tr('অবশিষ্ট','Remaining')} {data.remaining} {tr('কেজি','kg')}</p>}
    <b>{data.verified?tr('অডিট রেকর্ড মিলেছে','Audit chain verified'):tr('যাচাই অসম্পূর্ণ','Verification incomplete')}</b></>:<span>…</span>}
  </details>
}
