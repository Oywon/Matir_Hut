import { t } from '../../i18n'
import type { DocEntry, DocsCatalog } from './types'

const REPO_DOC_MODULES = import.meta.glob('../../docs/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const PLACEHOLDER_DOCS: DocEntry[] = [
  {
    slug: 'overview',
    title: t('nav.overview'),
    category: 'মূল ধারণা',
    path: 'docs/overview.md (placeholder)',
    fromRepoDocs: false,
    content: `# ${t('nav.bengali')} (${t('nav.english')}) পরিচিতি

> **কৃষকের ন্যায্য দাম, সবার জন্য স্বচ্ছ বাজার।** · প্রথম ফসল: পেঁয়াজ (ফরিদপুর পাইলট)

${t('nav.bengali')} কৃষি বাজারে তিনটি মূল স্তম্ভের ওপর কাজ করে:

1. **কৃষকের জন্য ন্যায্য দামের পরিসীমা:** উৎপাদন ব্যয়, মার্জিন এবং স্থানীয় বাজারদর অনুযায়ী হিসাবের ব্যাখ্যা দেখানো।
2. **দুই পক্ষের সম্মতিতে লট রেকর্ড:** কৃষক বিক্রির তথ্য জমা দেন এবং ক্রেতা নিশ্চিত করলে তবেই যাচাইকৃত লট তৈরি হয়; সব পরিবর্তন হ্যাশ-চেইন অডিট লগে সংরক্ষিত থাকে।
3. **মানব তত্ত্বাবধানে Radar:** অস্বাভাবিক ধারা কেবল পর্যালোচনার সংকেত তৈরি করে। মানুষ তথ্য যাচাই করেন।`,
  },
  {
    slug: 'flow-diagram',
    title: 'কাজের প্রবাহ (Flow Diagram)',
    category: 'স্থাপত্য',
    path: 'docs/flow-diagram.md (placeholder)',
    fromRepoDocs: false,
    content: `# লট ও পর্যালোচনা প্রবাহ

\`\`\`text
কৃষক বিক্রি এন্ট্রি (pending)
   ├── ৪৮ ঘণ্টায় উত্তর না পেলে -> unconfirmed
   ├── ক্রেতা বিরোধ জানালে ----> disputed -> মডারেটর মামলা
   └── ক্রেতা নিশ্চিত করলে ----> confirmed লট
          └── মজুত ঘোষণা (purpose, expected_release_date)
                 └── ছাড় রেকর্ড (release / loss) -> অডিট হ্যাশ চেইন
\`\`\`

প্রতিটি ধাপ \`AuditEvent\` টেবিলে \`SHA-256\` হ্যাশ চেইনের মাধ্যমে যুক্ত থাকে এবং পরিবর্তন বা মুছে ফেলা যায় না।`,
  },
  {
    slug: 'roles',
    title: 'ভূমিকা ও অনুমতি (Roles & Permissions)',
    category: 'অ্যাক্সেস নিয়ন্ত্রণ',
    path: 'docs/roles.md (placeholder)',
    fromRepoDocs: false,
    content: `# ব্যবহারকারীর ভূমিকা ও অধিকার

| ভূমিকা | কী দেখতে পারেন | কী করতে পারেন |
|---|---|---|
| **কৃষক (farmer)** | নিজ এলাকার ন্যায্য দাম, নিজের লট | বিক্রির এন্ট্রি ও বিরোধ দায়ের |
| **ক্রেতা (buyer)** | নিজের লট ও ন্যায্য পরিসীমা | বিক্রি নিশ্চিত/বাতিল, মজুত ঘোষণা, ছাড় রেকর্ড, আপিল |
| **মডারেটর (moderator)** | Radar সংকেত ও প্রমাণ প্যাক | ব্যাখ্যা গ্রহণ, নজরদারি, উর্ধ্বতন পর্যালোচনা |
| **অথরিটি (authority)** | সমষ্টিগত সূচক ও ব্রিফিং | শুধুমাত্র পাঠযোগ্য (Read-only) |
| **জনসাধারণ (public)** | নামবিহীন সমষ্টিগত দর | শুধুমাত্র পাঠযোগ্য (Read-only) |
| **অ্যাডমিন (admin)** | সূত্র ইনপুট ও অডিট চেইন | কনফিগ হালনাগাদ ও চেইন যাচাই |`,
  },
  {
    slug: 'alert-levels',
    title: 'সতর্কতার স্তর (Alert Levels)',
    category: 'Radar নীতি',
    path: 'docs/alert-levels.md (placeholder)',
    fromRepoDocs: false,
    content: `# সতর্কতা সংকেতের স্তর

- **সবুজ (Green):** ০টি নির্দেশক সক্রিয় — স্বাভাবিক বাজার আচরণ।
- **হলুদ (Yellow):** ১টি নির্দেশক সক্রিয় — প্রাথমিক পর্যবেক্ষণের জন্য চিহ্নিত।
- **কমলা (Orange):** ২ বা ততোধিক নির্দেশক সক্রিয় — মানব মডারেটরের পর্যালোচনা প্রয়োজন।
- **লাল (Red):** **কেবল মানব মডারেটর** উর্ধ্বতন পর্যালোচনায় পাঠালে তবেই লাল স্তর হয়।

> সিস্টেম কখনো অপরাধ বা দোষারোপ ঘোষণা করে না; প্রতিটি সংকেতের অর্থ **"অস্বাভাবিক ধারা, অনুগ্রহ করে পর্যালোচনা করুন"**।`,
  },
  {
    slug: 'methodology',
    title: 'হিসাবের পদ্ধতি ও গোপনীয়তা (Methodology)',
    category: 'সূত্র ও গোপনীয়তা',
    path: 'docs/methodology.md (placeholder)',
    fromRepoDocs: false,
    content: `# ন্যায্য দাম ও গোপনীয়তা পদ্ধতি

- **ন্যায্য দাম:** \`base = cost_per_kg * (1 + margin_rate)\`, এবং \`fair_range = base * (1 ± range_rate)\`।
- **পাবলিক গোপনীয়তা সীমা:** প্রতি উপজেলায় কমপক্ষে **৫ জন স্বতন্ত্র কৃষক** না থাকলে সারসংক্ষেপ গোপন রাখা হয়; প্রতিটি কৃষকের সর্বাধিক \`1,000 kg\` গণনায় ধরা হয় এবং গড় দাম নিকটতম \`৳5\`-এ পূর্ণায়িত হয়।
- **প্লেসহোল্ডার:** BARI বা DAE উৎস নিশ্চিত না হওয়া পর্যন্ত \`normal_storage_days\` প্লেসহোল্ডার হিসেবে চিহ্নিত।`,
  },
  {
    slug: 'evaluation-results',
    title: 'মূল্যায়ন ফলাফল (Evaluation Results)',
    category: 'গবেষণা ও QA',
    path: 'docs/evaluation-results.md (placeholder)',
    fromRepoDocs: false,
    content: `# মূল্যায়ন ফলাফল (Planned / Placeholder)

> এই অংশটি **Planned** — \`evals/backtest/\` ও \`evals/results/\` থেকে চূড়ান্ত ফলাফল যুক্ত হলে এখানে আসল সংখ্যা প্রদর্শিত হবে।

- **ব্যাক-টেস্ট মেট্রিক (Planned):** সতর্কতা অগ্রিম সময় (warning lead time) এবং ভ্রান্ত সতর্কতা হার (false-alarm rate)।
- **AI RAG মূল্যায়ন (Planned):** উদ্ধৃতি সঠিকতা (citation correctness) এবং অভিযোগমূলক শব্দ ফিল্টার পরীক্ষা।`,
  },
  {
    slug: 'roadmap',
    title: 'ভবিষ্যৎ পরিকল্পনা (Roadmap)',
    category: 'রোডম্যাপ',
    path: 'docs/roadmap.md (placeholder)',
    fromRepoDocs: false,
    content: `# রোডম্যাপ (Planned Features)

নিচের ফিচারগুলো এখনো নির্মিত হয়নি এবং **Planned** হিসেবে চিহ্নিত:

- **বাল্ক CSV আপলোড UI:** একসাথে একাধিক বিক্রির সারি যাচাই ও খসড়া প্রিভিউ।
- **বাংলা AI উপদেষ্টা (\`/advisor/ask\`):** যাচাইকৃত সূত্র ও RAG উদ্ধৃতিসহ সংলাপ।
- **প্রসারিত ফসল ও জেলা:** ফরিদপুর পেঁয়াজ পাইলটের পর পাবনা, রাজবাড়ী এবং অন্যান্য ফসলে সম্প্রসারণ।
- **টেলিগ্রাম / USSD ও ভয়েস সহায়তা:** স্বল্প ব্যান্ডউইথ ও ফিচার-ফোন ব্যবহারকারীদের জন্য।`,
  },
]

function extractTitle(markdown: string, fallbackPath: string): string {
  const match = /^#\s+(.+)$/m.exec(markdown)
  if (match) return match[1].trim()
  const base = fallbackPath.split('/').pop() ?? fallbackPath
  return base.replace(/\.md$/i, '')
}

function slugFromPath(path: string): string {
  return path
    .replace(/^.*\/docs\//, '')
    .replace(/\.md$/i, '')
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
}

export function loadDocsCatalog(): DocsCatalog {
  const entries = Object.entries(REPO_DOC_MODULES)
  if (!entries.length) {
    return { entries: PLACEHOLDER_DOCS, hasRepoDocs: false }
  }

  const parsed: DocEntry[] = entries
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([rawPath, content]) => ({
      slug: slugFromPath(rawPath),
      title: extractTitle(content, rawPath),
      category: rawPath.includes('/knowledge/')
        ? 'জ্ঞানভাণ্ডার'
        : rawPath.includes('/copy/')
          ? 'বাংলা কপি'
          : 'প্রজেক্ট ডকুমেন্ট',
      path: rawPath.replace(/^.*\/docs\//, 'docs/'),
      fromRepoDocs: true,
      content,
    }))

  return { entries: parsed, hasRepoDocs: true }
}

export function filterDocs(entries: DocEntry[], query: string): DocEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter(
    (entry) =>
      entry.title.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q) ||
      entry.content.toLowerCase().includes(q),
  )
}
