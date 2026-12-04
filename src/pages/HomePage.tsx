import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardCheck,
  Leaf,
  MapPin,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Wheat,
} from 'lucide-react'
import { AppShell } from '../layout/AppShell'

export function HomePage() {
  return (
    <AppShell>
      <main>
        <section className="hero-section">
          <div className="container hero-layout">
            <div className="hero-copy">
              <div className="eyebrow">
                <span className="eyebrow-dot" /> কৃষি বাজারে স্বচ্ছতার নতুন উদ্যোগ
              </div>
              <h1>
                কৃষকের ন্যায্য দাম,
                <br />
                <span>বাজারের স্বচ্ছতা।</span>
              </h1>
              <p className="hero-description">
                নির্ভরযোগ্য বাজারতথ্য, দুই পক্ষের সম্মতিতে বিক্রির রেকর্ড, আর ব্যাখ্যাযোগ্য নজরদারি—সব এক জায়গায়।
              </p>
              <div className="hero-actions">
                <Link className="button button-primary" to="/farmer/price">
                  আজকের বাজারদর দেখুন <ArrowRight size={17} />
                </Link>
                <Link className="button button-quiet" to="/onboarding">
                  প্ল্যাটফর্মে যোগ দিন
                </Link>
              </div>
              <div className="hero-note">
                <ShieldCheck size={16} /> তথ্য যাচাইযোগ্য, ব্যক্তিগত তথ্য সুরক্ষিত
              </div>
            </div>
            <div className="hero-visual" aria-label="Illustration of an agricultural market">
              <div className="visual-orbit orbit-one" />
              <div className="visual-orbit orbit-two" />
              <div className="sun-disc" />
              <div className="field field-back" />
              <div className="field field-front" />
              <div className="visual-stem stem-one" />
              <div className="visual-stem stem-two" />
              <div className="visual-stem stem-three" />
              <div className="floating-price">
                <span className="floating-icon">
                  <TrendingUp size={17} />
                </span>
                <span>
                  <small>ন্যায্য দাম</small>
                  <strong>তথ্যভিত্তিক</strong>
                </span>
                <span className="price-trend">
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <div className="visual-caption">
                <MapPin size={14} /> ফরিদপুর · পাইলট বাজার
              </div>
            </div>
          </div>
          <div className="hero-bottom container">
            <span>কৃষকের জন্য তৈরি, স্বচ্ছতার জন্য নির্মিত</span>
            <div>
              <span className="bottom-seed">
                <Leaf size={15} />
              </span>{' '}
              <b>Faridpur pilot</b>
              <i /> Onion market
            </div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="container trust-inner">
            <span>একটি ন্যায্য বাজারে দরকার</span>
            <div>
              <ShieldCheck size={17} /> যাচাইযোগ্য লেনদেন
            </div>
            <div>
              <TrendingUp size={17} /> ব্যাখ্যাযোগ্য দাম
            </div>
            <div>
              <PackageCheck size={17} /> দৃশ্যমান মজুত
            </div>
          </div>
        </section>

        <section className="section section-how" id="how-it-works">
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow plain">স্বচ্ছতার তিন ধাপ</span>
              <h2>
                একটি বিক্রি থেকে
                <br />
                <span>বিশ্বাসযোগ্য বাজারতথ্য।</span>
              </h2>
              <p>প্রতিটি ধাপ দায়িত্বশীল মানুষের নিয়ন্ত্রণে; প্রযুক্তি তথ্য সাজায়, সিদ্ধান্ত চাপিয়ে দেয় না।</p>
            </div>
            <div className="steps-grid">
              <article className="step-card">
                <span className="step-number">01</span>
                <span className="step-icon">
                  <Wheat size={21} />
                </span>
                <h3>ন্যায্য দাম জানুন</h3>
                <p>উৎপাদন ব্যয় ও স্থানীয় বাজার পর্যবেক্ষণের ভিত্তিতে হিসাবের ব্যাখ্যা দেখুন।</p>
              </article>
              <article className="step-card">
                <span className="step-number">02</span>
                <span className="step-icon">
                  <ClipboardCheck size={21} />
                </span>
                <h3>দুই পক্ষের সম্মতি</h3>
                <p>কৃষক বিক্রির তথ্য জমা দেন, ক্রেতা নিশ্চিত করলে তবেই যাচাইকৃত লট তৈরি হয়।</p>
              </article>
              <article className="step-card" id="radar">
                <span className="step-number">03</span>
                <span className="step-icon">
                  <ShieldCheck size={21} />
                </span>
                <h3>মানুষের তত্ত্বাবধানে নজরদারি</h3>
                <p>অস্বাভাবিক সংকেত পর্যালোচনার জন্য যায়—এটি অভিযোগ বা আইনি সিদ্ধান্ত নয়।</p>
              </article>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="container cta-panel">
            <div>
              <span className="eyebrow plain">স্বচ্ছ বাজার, শক্তিশালী কৃষক</span>
              <h2>
                আপনার এলাকার দাম
                <br />
                দেখে শুরু করুন।
              </h2>
            </div>
            <Link to="/farmer/price" className="button button-light">
              বাজারদর দেখুন <ArrowRight size={16} />
            </Link>
            <span className="cta-leaf">
              <Leaf size={74} />
            </span>
          </div>
        </section>
      </main>
    </AppShell>
  )
}
