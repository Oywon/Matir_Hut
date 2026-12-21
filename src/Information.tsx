import { Link, useLocation } from 'react-router-dom'
import {language} from './i18n'
import {brand} from './config/brand'
import {Leaf, Warehouse, Users, ShieldCheck} from 'lucide-react'

import {sections} from './infoRoutes'
const tr=(bn:string,en:string)=>language()==='bn'?bn:en
const labels=()=>[tr('যেভাবে কাজ করে','How it works'),tr('গোপনীয়তা','Privacy'),tr('ব্যবহারের শর্ত','Terms'),
  tr('লেখার নিয়ম','Posting rules'),tr('রিপোর্ট ও আপিল','Reporting and appeals')]
export function InformationLinks(){
  return <nav className="info-links container" aria-label={tr('নীতি ও সহায়তা','Policies and help')}>{sections.map((path,i)=>
    <Link key={path} to={'/'+path}>{labels()[i]}</Link>)}</nav>
}

export function Information(){
  const route=useLocation().pathname.slice(1).replace(/\/$/,'').toLowerCase()
  const steps=[
    [Leaf,tr('কৃষক','Farmer'),tr('এলাকা বেছে খরচভিত্তিক দাম দেখুন। ক্রেতা, পরিমাণ ও কেজির দাম মিলিয়ে বিক্রি লিখুন।','Check the cost-based range for your area. Record the buyer, weight and rate per kilogram.')],
    [Warehouse,tr('ক্রেতা','Buyer'),tr('অনুমোদনের পর বিক্রির তথ্য মিলিয়ে নিশ্চিত করুন বা আপত্তি জানান। নিশ্চিত হলে লট তৈরি হবে। কোথায় পণ্য রাখছেন এবং ছাড়ার তারিখ লিখুন।','After approval, confirm or dispute the sale. Confirmation creates a lot. Declare its storage location and expected release date.')],
    [ShieldCheck,tr('পর্যালোচক','Reviewer'),tr('মজুত ও পণ্য ছাড়ার তথ্যে অস্বাভাবিক ধারা পেলে মানুষ তা যাচাই করেন। কোনো সংকেত একা অনিয়মের প্রমাণ নয়।','People review unusual patterns in storage or release. A signal alone cannot establish wrongdoing.')],
    [Users,tr('জনসাধারণ','Public'),tr('পর্যাপ্ত তথ্য থাকলে এলাকার সারসংক্ষেপ দেখুন। কমিউনিটির লেখা ব্যক্তিগত অভিজ্ঞতা। এগুলো বাজারের সংকেত তৈরি করে না।','Read area summaries when enough reports exist. Community experiences do not generate market signals.')]
  ] as const
  const notes:Record<string,string[]> = {
    privacy:[
      tr('অ্যাকাউন্টের জন্য প্রদর্শিত নাম, ফোন বা ইমেইল, এলাকা এবং পাসওয়ার্ডের হ্যাশ রাখা হয়। নতুন যোগাযোগের তথ্য এনক্রিপ্ট করে রাখা হয়। লগইনের সময় ডিভাইসের ধরন ও ব্যবহারের সময় নথিভুক্ত হয়।','We store a display name, phone or email, district and password hash. New contact details are encrypted. Sessions record a device type and activity time.'),
      tr('প্রকাশ্য লেখায় ছদ্মনাম দেখা যায়। ছবির মেটাডেটা বাদ দেওয়া হয়। ভয়েস চালু করলে আপনার ব্রাউজার শব্দ তার সেবাদাতার কাছে পাঠাতে পারে। অ্যাপ অডিও সংরক্ষণ করে না।','Posts display aliases. Uploaded community photos lose embedded metadata. Your browser may send speech to its provider when enabled. This app stores no audio.'),
      tr('সংরক্ষিত দাম ও পাঠানোর অপেক্ষায় থাকা তথ্য এই ডিভাইসে থাকে। লগআউটে অপেক্ষমাণ তথ্য মুছে যায়। সাত দিনের বেশি পুরোনো অনুরোধ পরবর্তী সিঙ্কে বাদ যায়।','Saved prices and unsent changes stay on this device. Signing out clears pending changes. Items older than seven days expire at the next sync.'),
      tr('অ্যাকাউন্ট মুছে ফেলার অনুরোধের সাত দিনের মধ্যে আবার লগইন করলে অনুরোধ বাতিল হয়। পরে পরিচয়, প্রোফাইল ও নিজের পোস্ট মুছে ফেলার কাজ চলে। লেনদেন, অডিট ও পুরোনো নথির কিছু তথ্য থেকে যায়।','Signing in within seven days cancels a deletion request. After that, the worker erases identity, profile and authored posts. Transactions, audit history and some historical references remain.')
    ],
    terms:[
      tr('নিজের তথ্য ব্যবহার করুন। শুধু নিজের বিক্রি লিখুন এবং মিলিয়ে নিশ্চিত করুন। পরীক্ষামূলক ডেমোতে কেবল কাল্পনিক তথ্য দিন।','Use your own details and verify transactions before confirming. Only enter fictional data in the demo.'),
      tr('দামের সীমা উৎপাদন ব্যয় ও নির্ধারিত মুনাফার ভিত্তিতে হিসাব। এটি সরকারি দাম নয়। অ্যাপ টাকা বা পণ্য লেনদেন করে না।','The price range uses recorded costs and configured margins. It is advisory. The platform does not settle payments or deliver goods.'),
      tr('ভয়েসের ভুল হতে পারে। পরিমাণ, ক্রেতা, তারিখ ও দাম নিজে মিলিয়ে নিন।','Speech recognition can make mistakes. Check the buyer, quantity, date and price before submission.')
    ],
    'content-policy':[
      tr('ব্যক্তিগত অভিজ্ঞতা শেয়ার করুন। কারও নাম, ফোন, ইমেইল, লিংক, পরিচয়পত্র বা ব্যক্তিগত ছবি দেবেন না। অভিযোগ বা হয়রানিমূলক লেখা পর্যালোচনায় যাবে।','Share first-hand experiences. Leave out names, contact details, links, IDs, private images and accusations. Concerning text is held for review.'),
      tr('প্রথম দুটি পোস্ট, সম্পাদিত লেখা ও ছবিসহ পোস্ট প্রকাশের আগে যাচাই করা হয়। একটি পোস্টে চারটি পর্যন্ত ছবি দিন। প্রকাশিত লেখা সবাই পড়তে পারেন।','The first two posts, edits and posts with photos go to review. Up to four photos are allowed. Published posts are public.'),
      tr('পোস্টের বক্তব্য লেখকের। শুধু অ্যাপের হিসাব করা দামের পাশে সময় ও উৎস দেখানো হয়।','User text expresses opinion. The calculated price label identifies a separate rule-based calculation.')
    ],
    'takedown-and-appeal':[
      tr('লগইন করে পোস্ট বা মন্তব্যের রিপোর্ট বোতামে কারণ বেছে পাঠান। তিনজন আলাদা সদস্য রিপোর্ট করলে লেখাটি যাচাই পর্যন্ত আড়ালে থাকে।','Sign in, open Report on a post or comment and choose a reason. Three independent reports hide it for review.'),
      tr('পর্যালোচক লেখা অনুমোদন করতে, সংশোধন চাইতে বা সরাতে পারেন। আমার লেখা পাতায় সিদ্ধান্ত দেখুন। সরানো হলে একবার আপিল করা যায়।','A reviewer can publish, request changes or remove content. Find the decision in My posts. A removed item may be appealed once.')
    ]
  }
  return <main className="container info-page">
    <span className="eyebrow plain">{language()==='bn'?brand.name_bn:brand.name_en}</span>
    <h1>{labels()[sections.indexOf(route)]}</h1>
    {route==='process'?<><ol>{steps.map(([Icon,label,body],index)=>
      <li key={label}><span><Icon size={24}/>{index+1}</span><div><h2>{label}</h2><p>{body}</p></div></li>)}</ol>
      <Link to="/market" className="button button-primary">{tr('বাজারদর দেখুন','View prices')}</Link></>:
      <><p className="draft">{tr('আইনি পর্যালোচনার জন্য খসড়া। এটি আইনি পরামর্শ নয়।','Draft for legal review. Not legal advice.')}</p>
        {notes[route].map(p=><p key={p}>{p}</p>)}</>}
  </main>
}
