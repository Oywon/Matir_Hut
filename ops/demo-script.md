# ShwachhaHut (স্বচ্ছহাট) — 180-Second Demo Script

> **Notice:** All accounts, phone numbers, OTPs, and Faridpur onion price inputs referenced below are **DEVELOPMENT / DEMO ONLY**. Never use demo credentials in production, and never present simulated pilot figures as verified market data.

---

## 1. Demo Objective

Prove that **SwachchhoHat (স্বচ্ছহাট)** delivers a Bangla-first, low-bandwidth-friendly, tamper-evident agricultural transparency loop:

1. **Fair-price clarity:** Farmers inspect an explainable, source-labeled cost-plus fair-price range with explicit `সিমুলেটেড / ডেমো তথ্য` indicators.
2. **Two-party accountability:** Farmers record sales (including an explicit warning when entering an out-of-range price), and verified inventory lots are created **only** after buyer confirmation.
3. **Stock & audit visibility:** Buyers declare storage purpose and record stock releases, while both parties inspect hash-linked audit timelines and Low-Bandwidth Mode.

---

## 2. Pre-Demo Setup (Actual Project Configuration)

### Required Tools & Environment
- **Node.js** `20.19+` or `22.12+` and **npm**
- **Python** `3.11+` (when running the live FastAPI backend)
- Modern Chromium/Firefox browser (tested at desktop `1280×800` and mobile `375×812`)

### Option A: Live Local Backend + Frontend (Recommended for full API persistence)
1. **Backend (`backend/`):**
   ```powershell
   cd backend
   .\.venv\Scripts\Activate.ps1
   Copy-Item .env.example .env   # if not already created; keep APP_ENV=development
   alembic upgrade head
   $env:DEMO_PASSWORD = "<choose-local-demo-password>"
   python -m app.seed
   uvicorn app.main:app --reload
   ```
   - Backend runs at `http://localhost:8000` (Swagger docs at `http://localhost:8000/api/docs`).
   - `backend/app/seed.py` seeds synthetic Faridpur onion cost inputs, market observations, and development accounts (`APP_ENV=development` required).

2. **Frontend (repository root):**
   ```powershell
   npm install
   npm run dev
   ```
   - Frontend runs at `http://localhost:5173` and proxies `/api/*` to `http://localhost:8000` (`vite.config.ts`).

### Option B: Frontend-Only MSW Mock Mode (No Backend Required)
In `src/main.tsx` and `src/auth/mockAuth.ts`, development mocks require `import.meta.env.DEV === true`:
```powershell
$env:VITE_ENABLE_MOCKS = "true"
$env:VITE_ENABLE_MOCK_AUTH = "true"
npm run dev
```
- Uses `public/mockServiceWorker.js` and `src/mocks/handlers.ts`.

### Browser Preparation
- Open `http://localhost:5173` in a clean browser profile (language defaults to Bangla `bn`).
- Open a second private/incognito window (or sign out and switch accounts) for the Buyer segment.
- Verify no console errors and that `সিমুলেটেড / ডেমো তথ্য` strip is visible at the top.

---

## 3. Demo Accounts (DEVELOPMENT / DEMO ONLY)

> **WARNING:** **DEVELOPMENT / DEMO ONLY.** Never deploy or reuse these credentials in production.

| Role | Phone Number | Auth Notes |
|---|---|---|
| Farmer (`farmer`) | `+8801700000001` (`01700000001`) | Password: local `DEMO_PASSWORD` (live backend) **OR** Dev Mock OTP `123456` / Dev Mock button (`VITE_ENABLE_MOCK_AUTH=true` / `VITE_ENABLE_MOCKS=true`) |
| Buyer (`buyer`) | `+8801700000002` (`01700000002`) | Same as above |
| Moderator (`moderator`) | `+8801700000003` (`01700000003`) | Same as above (staff review) |
| Authority (`authority`) | `+8801700000004` (`01700000004`) | Same as above (oversight) |
| Admin (`admin`) | `+8801700000005` (`01700000005`) | Same as above (configuration) |

---

## 4. Timed 180-Second Walkthrough

| Segment | Target Time | Cumulative |
|---|---|---|
| Intro & Public Landing | 15s | 0:15 |
| Farmer Workflow (Login, Fair Price, Sale Entry, Lots/Timeline/Dispute) | 85s | 1:40 |
| Buyer Workflow (Pending Confirm/Reject, Stock Declaration, Release, Lots, Appeals) | 65s | 2:45 |
| Low-Bandwidth Mode & Wrap-Up | 15s | 3:00 (180s) |

---

### Part A — Landing Overview (0:00 – 0:15)
- **Route:** `/`
- **Action:** Point out the header (`স্বচ্ছহাট`), top `সিমুলেটেড / ডেমো তথ্য` strip, and `আজকের বাজারদর দেখুন` CTA.
- **Expected Screen:** Bangla landing page with clear guidance disclaimer.
- **Narration (বাংলা):** *"স্বচ্ছহাট কৃষক ও ক্রেতার জন্য বাংলায় স্বচ্ছ বাজারতথ্য এবং দুই পক্ষের সম্মতিতে বিক্রয়ের হিসাব নিশ্চিত করে। উপরেই স্পষ্ট লেখা আছে যে পাইলটের মূল্যতথ্য সিমুলেটেড।"*

---

### Part B — Farmer Workflow (0:15 – 1:40)

#### Step B1: Farmer Login (15s)
- **Route:** `/login`
- **Action:**
  - Click header `লগইন`.
  - **In MSW/Dev Mock mode:** Enter `01700000001`, click `ওটিপি পাঠান`, enter `123456`, click `ওটিপি যাচাই করুন` (or click `ডেভ মক হিসেবে প্রবেশ: কৃষক`).
  - **In live backend mode:** Switch to `পাসওয়ার্ড দিয়ে প্রবেশ` tab, enter `01700000001` and local `DEMO_PASSWORD`, click `লগইন করুন`.
- **Expected Result:** Redirects to `/farmer/price`.
- **Narration (বাংলা):** *"কৃষক নিজের মোবাইল নম্বর দিয়ে লগইন করলে সরাসরি তার এলাকার ন্যায্য দামের পাতায় চলে যান।"*

#### Step B2: Fair Price & Simulated Indicator (20s)
- **Route:** `/farmer/price`
- **Action:** Show price range card (`ন্যায্য দামের পরিসর`), `সিমুলেটেড` badge, `তথ্যের উৎস` (`source_label`), `সর্বশেষ হালনাগাদ` (`updated_at`), and `কীভাবে হিসাব হলো` breakdown.
- **Expected Screen:** Displays e.g. `৳ ৪১.৮০ – ৪৬.২০ / কেজি`, source label, timestamp, and itemized market observations.
- **Narration (বাংলা):** *"এখানে কৃষক আজকের নির্দেশনামূলক ন্যায্য দাম, সিমুলেটেড ব্যাজ, তথ্যের উৎস, সর্বশেষ হালনাগাদ সময় এবং কীভাবে হিসাব হয়েছে তা দেখতে পাচ্ছেন।"*

#### Step B3: Sale Entry & Out-of-Range Price Warning (25s)
- **Route:** `/farmer/sale`
- **Action:**
  1. Click `বিক্রি জমা দিন` in navigation.
  2. Enter `পরিমাণ (কেজি)` = `১২৫` (Bangla digits accepted), `দাম / কেজি (৳)` = `৩০.০০` (below fair range), select `ক্রেতা` (`পদ্মা ট্রেডার্স`).
  3. Observe warning box: `⚠️ এই দাম আজকের ন্যায্য রেঞ্জের বাইরে। আপনি নিজের সিদ্ধান্ত নিতে পারেন।` and notice `বিক্রির তথ্য জমা দিন` is disabled until checking `তবুও জমা দিন`.
  4. Check `তবুও জমা দিন` and click `বিক্রির তথ্য জমা দিন`.
- **Expected Result:** Redirects to `/farmer/lots` with notice `বিক্রির তথ্য জমা হয়েছে। ক্রেতার নিশ্চিতকরণের অপেক্ষায় আছে।`
- **Narration (বাংলা):** *"বিক্রির সময় বাংলা সংখ্যাতেই পরিমাণ ও দাম দেওয়া যায়। দাম ন্যায্য রেঞ্জের বাইরে হলে সতর্কবার্তা আসে; কৃষক সচেতনভাবে সম্মতি দিয়েই কেবল জমা দিতে পারেন।"*

#### Step B4: Farmer Lots, Audit Timeline & Dispute (25s)
- **Route:** `/farmer/lots` → `/farmer/lots/:id`
- **Action:**
  1. Show `অপেক্ষমাণ` status badge (icon + text) in `/farmer/lots`.
  2. Click `বিস্তারিত দেখুন` on a pending transaction (`txn-001`).
  3. On `/farmer/lots/:id`, point out `অডিট ও ইভেন্ট টাইমলাইন` (`submitted` event) and `বিরোধ জানান` button (eligible only for own `pending` lot; click `বিরোধ জানান` to show modal, then `বাতিল করুন` to keep lot pending for buyer demo, or submit on a spare lot).
  4. *(Optional 5s mention)* Point out `বাল্ক আপলোড (CSV)` (`/farmer/bulk`) for multi-row UTF-8 CSV preview & confirm.
- **Expected Result:** Read-only chronological audit timeline and accessible dispute modal.
- **Narration (বাংলা):** *"প্রতিটি লটের অবস্থা আইকনসহ দেখা যায় এবং বিস্তারিত পাতায় অডিট টাইমলাইন ও প্রয়োজনে অপেক্ষমাণ লটে বিরোধ জানানোর সুযোগ আছে।"*

---

### Part C — Buyer Workflow (1:40 – 2:45)

#### Step C1: Buyer Login & Pending Confirm/Reject (20s)
- **Route:** `/login` → `/buyer/pending`
- **Action:**
  1. Sign in as Buyer (`01700000002`). Lands on `/buyer/pending` (`অপেক্ষমাণ বিক্রির অনুরোধ`).
  2. Point out `নিশ্চিত করুন` and `বাতিল করুন` actions (briefly mention `বাতিল করুন` opens a reason modal recording a dispute).
  3. Click `নিশ্চিত করুন` on a pending sale.
- **Expected Result:** Calls `POST /transactions/:id/confirm` with `{ confirm: true }`, shows success banner `লেনদেন সফলভাবে নিশ্চিত হয়েছে এবং যাচাইকৃত লট তৈরি হয়েছে।`, and creates a verified inventory lot.
- **Narration (বাংলা):** *"এবার ক্রেতা লগইন করে অপেক্ষমাণ বিক্রয় যাচাই করছেন। ক্রেতা নিশ্চিত করলেই কেবল যাচাইকৃত ইনভেন্টরি লট তৈরি হয়।"*

#### Step C2: Buyer Lots & Stock Declaration (20s)
- **Route:** `/buyer/lots` → `/buyer/lots/:id/declare-stock`
- **Action:**
  1. Click `মজুত ও লট` in navigation.
  2. On an undeclared lot (`ঘোষণা বাকি`), click `মজুতের ঘোষণা দিন`.
  3. Select `মজুতের উদ্দেশ্য` (`সংরক্ষণ`), enter `সংরক্ষণ বা গুদামের স্থান` (e.g. `কানাইপুর গুদাম-৩`), pick `প্রত্যাশিত ছাড়ের তারিখ` (today or future), and click `মজুত ঘোষণা সংরক্ষণ করুন`.
- **Expected Result:** Saves immutable declaration in audit log and displays `ঘোষিত` badge.
- **Narration (বাংলা):** *"নিশ্চিতকৃত লটে ক্রেতা মজুতের উদ্দেশ্য, গুদামের অবস্থান এবং প্রত্যাশিত ছাড়ের তারিখ ঘোষণা করেন।"*

#### Step C3: Stock Release Recording (15s)
- **Route:** `/buyer/lots/:id/release`
- **Action:**
  1. Return via `মজুত তালিকায় ফিরুন` and click `মজুত ছাড়` on a declared lot (`ছাড়যোগ্য`).
  2. Enter `ছাড়কৃত পরিমাণ (কেজি)` = `২০.৫` and optional note, note the read-only automatic server timestamp disclosure, and click `মজুত ছাড় নথিভুক্ত করুন`.
- **Expected Result:** Remaining stock updates immediately (`বর্তমান উপলব্ধ মজুত`) and records `stock_release`.
- **Narration (বাংলা):** *"মজুত ছাড়ার সময় অবশিষ্ট পরিমাণ স্বয়ংক্রিয়ভাবে হালনাগাদ হয় এবং অডিট লগে যুক্ত থাকে।"*

#### Step C4: Buyer Appeals & Notifications (10s)
- **Route:** `/buyer/appeals`
- **Action:**
  1. Click `আপিল ও বিজ্ঞপ্তি` in navigation.
  2. Show notifications list (`পঠিত চিহ্নিত করুন`), `নতুন আপিল` modal button, and transparent note that historical buyer appeals list awaits backend `GET /appeals`.
- **Narration (বাংলা):** *"আপিল ও বিজ্ঞপ্তি পাতায় ক্রেতা নিজস্ব সতর্কবার্তা দেখতে পারেন এবং অনুমোদিত মামলায় আপিল করতে পারেন।"*

---

### Part D — Low-Bandwidth Mode & Closing (2:45 – 3:00)
- **Action:** Click `লো-ব্যান্ডউইথ` toggle in the header (`বন্ধ` → `চালু`).
- **Expected Result:** Active banner `লো-ব্যান্ডউইথ মোড সক্রিয়` appears, animations/heavy visual effects disable, automatic background refetches pause, and preference persists across refresh (`localStorage`).
- **Narration (বাংলা):** *"গ্রামীণ ও দুর্বল নেটওয়ার্কের জন্য রয়েছে লো-ব্যান্ডউইথ মোড—যা অ্যানিমেশন ও অপ্রয়োজনীয় রিফ্রেশ বন্ধ রেখে সব মূল কাজ সচল রাখে।"*

---

## 5. Demo Completion Checklist

- [ ] Backend running (`uvicorn app.main:app --reload`) and seeded (`python -m app.seed`), **OR** MSW mock env flags explicitly enabled (`VITE_ENABLE_MOCKS=true` & `VITE_ENABLE_MOCK_AUTH=true`)
- [ ] Frontend running at `http://localhost:5173` with zero browser console errors
- [ ] Language set to Bangla (`bn`) by default; `EN` toggle tested
- [ ] Verified `সিমুলেটেড / ডেমো তথ্য` banner is visible and never hidden
- [ ] Farmer account (`+8801700000001`) has access to `/farmer/price`, `/farmer/sale`, `/farmer/lots`
- [ ] Buyer account (`+8801700000002`) has at least one `pending` sale to confirm and one declared lot to release
- [ ] `লো-ব্যান্ডউইথ` toggle verified and reset to `বন্ধ` before starting the demo
- [ ] No private `.env` files, terminals with secrets, or internal admin tools visible during screen share
