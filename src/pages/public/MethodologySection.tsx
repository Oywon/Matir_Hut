import { Lock, Scale, ShieldAlert } from 'lucide-react'
import { AlertBadge, Badge, Card, CardHeader } from '../../components'

export function MethodologySection() {
  return (
    <section aria-label="হিসাবের পদ্ধতি ও গোপনীয়তা নীতি" className="sh-method-grid">
      <Card>
        <CardHeader
          title="১. ন্যায্য দামের হিসাবের পদ্ধতি"
          subtitle="সব হিসাব নির্ধারিত কোডে সম্পন্ন হয়; কোনো AI বা LLM দাম গণনা করে না।"
          action={<Scale size={19} aria-hidden="true" />}
        />
        <div className="sh-formula-box">
          base = cost_per_kg × (1 + margin_rate)
          <br />
          fair_range = base × (1 ± range_rate)
        </div>
        <ul className="sh-plain-list" style={{ marginTop: 12 }}>
          <li>উৎপাদন ব্যয়, মার্জিন এবং ব্যান্ড শতাংশ কনফিগারেশন টেবিল থেকে সংস্করণসহ নেওয়া হয়।</li>
          <li>এটি কৃষক ও ক্রেতার জন্য নির্দেশনামূলক তথ্য—সরকারি বা বাধ্যতামূলক দর নয়।</li>
          <li>প্রতিটি দামের সাথে উৎস এবং সর্বশেষ হালনাগাদের সময় স্পষ্টভাবে দেখানো হয়।</li>
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="২. গোপনীয়তা ও সমষ্টিগত প্রকাশের নিয়ম"
          subtitle="জনসমক্ষে কোনো ব্যক্তি বা ব্যবসার নাম কখনো প্রদর্শিত হয় না।"
          action={<Lock size={19} aria-hidden="true" />}
        />
        <ul className="sh-plain-list">
          <li>প্রতি উপজেলায় কমপক্ষে <strong>৫ জন স্বতন্ত্র কৃষকের</strong> নিশ্চিত বিক্রি না থাকলে সারসংক্ষেপ গোপন (suppressed) রাখা হয়।</li>
          <li>প্রতিটি কৃষকের কেবল প্রথম নিশ্চিত লেনদেন (সর্বোচ্চ ১,০০০ কেজি সীমায়) সমষ্টিতে যুক্ত হয়।</li>
          <li>গড় দাম নিকটতম ৳৫-এ পূর্ণায়িত এবং লেনদেন সংখ্যা ও পরিমাণ ব্যান্ড আকারে (যেমন ৫–৯, ১০০–১৯৯ কেজি) দেখানো হয়।</li>
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="৩. নজরদারি সংকেতের স্তর (Alert Levels)"
          subtitle="সংকেত কেবল 'অস্বাভাবিক ধারা, পর্যালোচনা প্রয়োজন' বোঝায় — কখনো দোষারোপ নয়।"
          action={<ShieldAlert size={19} aria-hidden="true" />}
        />
        <div className="sh-alert-list">
          <div className="sh-alert-row">
            <AlertBadge level="green" />
            <span>০টি নির্দেশক সক্রিয় — স্বাভাবিক বাজার আচরণ।</span>
          </div>
          <div className="sh-alert-row">
            <AlertBadge level="yellow" />
            <span>১টি নির্দেশক সক্রিয় — প্রাথমিক পর্যবেক্ষণের জন্য চিহ্নিত।</span>
          </div>
          <div className="sh-alert-row">
            <AlertBadge level="orange" />
            <span>২ বা ততোধিক নির্দেশক সক্রিয় — মানব মডারেটরের পর্যালোচনা প্রয়োজন।</span>
          </div>
          <div className="sh-alert-row">
            <AlertBadge level="red" />
            <span>কেবল মানব মডারেটর &ldquo;উর্ধ্বতন পর্যালোচনা&rdquo; (escalate) করলে লাল স্তর হয়।</span>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="৪. সীমাবদ্ধতা ও প্লেসহোল্ডার তথ্য"
          subtitle="যা এখনো নির্মিত বা যাচাইকৃত নয়, তা স্পষ্টভাবে চিহ্নিত।"
          action={<Badge tone="yellow">Placeholder · প্লেসহোল্ডার</Badge>}
        />
        <ul className="sh-plain-list">
          <li>
            <strong>স্বাভাবিক সংরক্ষণ সময় (Normal storage days):</strong> BARI বা DAE-এর আনুষ্ঠানিক উৎস নিশ্চিত না হওয়া পর্যন্ত এটি কনফিগ প্লেসহোল্ডার হিসেবে চিহ্নিত।
          </li>
          <li>
            <strong>সিমুলেটেড তথ্য:</strong> পাইলট ডেমোতে ব্যবহৃত সব সিমুলেটেড মূল্য ও লট স্পষ্টভাবে <code>Simulated</code> ব্যাজসহ প্রদর্শিত।
          </li>
          <li>
            <strong>সমন্বিত যাচাই:</strong> প্রতিটি লট পরিবর্তন হ্যাশ-চেইন অডিট লগে সংরক্ষিত থাকে এবং কখনো মুছে ফেলা হয় না।
          </li>
        </ul>
      </Card>
    </section>
  )
}
