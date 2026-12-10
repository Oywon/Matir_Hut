# ShwachhaHut (স্বচ্ছহাট) — Demo Fallback Guide

> **Golden Rule:** Never represent MSW mock data, synthetic seed data, screenshots, or prerecorded video as live production data. Always state clearly to the audience when fallback or simulated mode is active.

---

## 1. Network Failure Procedure

If internet or local network drops during a live demonstration:

1. **Do not panic or repeatedly click submit buttons:** SwachchhoHat protects form inputs on network failures (`ইন্টারনেট সংযোগ নেই` / preserved form text) and prevents duplicate submissions.
2. **Enable Low-Bandwidth Mode (`লো-ব্যান্ডউইথ`):** Click the `লো-ব্যান্ডউইথ` toggle in the header to stop automatic window-focus/reconnect background refetches.
3. **If running locally (`localhost`):** Local Vite (`http://localhost:5173`) and local FastAPI (`http://localhost:8000`) do **not** require external internet. Only remote tunnels (`cloudflared` / `ngrok`) or Google Fonts CDN (`index.css`) depend on internet.
4. **If demonstrating over a remote tunnel and internet drops:** Switch immediately to local `http://localhost:5173` on the presenter laptop, or proceed to Section 2/3 below.

---

## 2. Backend Unavailable Procedure

If `http://localhost:8000` is unreachable, crashed, or returning `5xx` (`সার্ভারে সমস্যা`):

1. **Quick local recovery check (30 seconds):**
   - Check the backend terminal. If stopped, restart from `backend/`:
     ```powershell
     cd backend
     .\.venv\Scripts\Activate.ps1
     uvicorn app.main:app --reload
     ```
   - Verify health endpoint locally: `http://localhost:8000/api/v1/health` and `http://localhost:8000/api/v1/ready`.
2. **If database is corrupted or unseeded in development:**
   ```powershell
   cd backend
   alembic upgrade head
   $env:DEMO_PASSWORD = "<local-demo-password>"
   python -m app.seed
   ```
3. **If the backend cannot be recovered in < 30 seconds:** Activate **MSW Development Fallback** (Section 3) and explicitly inform the audience that the demo is running against local simulated browser mocks.

---

## 3. MSW Development Fallback (Verified in Codebase)

SwachchhoHat includes a verified Mock Service Worker (`src/mocks/browser.ts`, `src/mocks/handlers.ts`, `public/mockServiceWorker.js`) and an isolated development mock auth adapter (`src/auth/mockAuth.ts`).

### Important Constraints (Verified in `src/main.tsx` and `src/auth/mockAuth.ts`)
- MSW starts **only** when `import.meta.env.DEV === true` **and** `VITE_ENABLE_MOCKS === 'true'`.
- Dev Mock OTP (`123456`) and quick role buttons work **only** when `import.meta.env.DEV === true` **and** `VITE_ENABLE_MOCK_AUTH === 'true'`.
- Neither flag works in production builds (`npm run build` / `vite preview`).

### Exact Steps to Activate MSW Fallback
1. Stop the current `npm run dev` process (`Ctrl+C`) if running without mock flags.
2. In the repository root (PowerShell), set the environment flags and start Vite dev server:
   ```powershell
   $env:VITE_ENABLE_MOCKS = "true"
   $env:VITE_ENABLE_MOCK_AUTH = "true"
   npm run dev
   ```
3. Open `http://localhost:5173` (hard refresh `Ctrl+Shift+R` so `public/mockServiceWorker.js` registers cleanly).

### How to Confirm Fallback Data Is Simulated
Verify all of the following indicators are visible:
1. **Top simulated strip:** `সিমুলেটেড / ডেমো তথ্য` is displayed beneath the header.
2. **Dev mock auth pill (when signed in via Dev Mock):** Red pill `ডেভেলপমেন্ট মক অথেনটিকেশন সক্রিয় — এটি প্রোডাকশন অথেনটিকেশন নয়।` appears in the strip.
3. **Login page hints:** `/login` shows `ডেভেলপমেন্ট মক ওটিপি সক্রিয়: টেস্টের জন্য কোড 123456 ব্যবহার করুন।` and the `ডেভেলপমেন্ট মক সেশন (শুধুমাত্র লোকাল টেস্টের জন্য)` role buttons.
4. **Fair-price badge & labels:** `/farmer/price` shows `সিমুলেটেড` badge and `Simulated pilot observation` / `Simulated Faridpur pilot cost model`.
5. **Browser DevTools:** Network requests show `[MSW]` interception in DevTools Console.

### Mock-Mode Differences to Keep in Mind
- MSW holds state in memory per browser tab session (`devTransactionStatuses`, `devDeclaredLots`, `devReadNotifications`, `devBulkBatches` in `src/mocks/handlers.ts`). Hard reloading resets in-memory mock mutations.
- `AppealModal` notifications in `MOCK_NOTIFICATIONS` do not contain a structured `case_id`, so direct appeal submission from the mock notification is intentionally blocked by the frontend safeguard (as documented in `FRONTEND_BACKEND_DEPENDENCIES.md`).

---

## 4. Screenshot Fallback (Zero-Runtime Backup)

If both backend and local browser runtime fail (e.g., presenter hardware/Node failure):

1. Keep pre-captured PNG screenshots ready in a local presentation folder (e.g., `Desktop/ShwachhaHut-Backup-Slides/`) **before** the event:
   - `01-home-bn.png` (`/`)
   - `02-farmer-fair-price.png` (`/farmer/price` showing simulated badge & breakdown)
   - `03-farmer-sale-warning.png` (`/farmer/sale` showing out-of-range warning)
   - `04-farmer-lots-timeline.png` (`/farmer/lots/txn-002` showing audit timeline)
   - `05-buyer-pending.png` (`/buyer/pending`)
   - `06-buyer-declare-and-release.png` (`/buyer/lots`)
   - `07-low-bandwidth-mobile-375.png` (375px mobile view with `লো-ব্যান্ডউইথ মোড সক্রিয়`)
2. Present screenshots sequentially following the exact same 180-second narration, clearly stating *"এটি পূর্ব-সংরক্ষিত ডেমো স্ক্রিনশট"*.

---

## 5. Prerecorded Video Fallback

1. Record a clean 1080p MP4 walkthrough (`<= 180` seconds) before the demo using the exact steps in `ops/demo-script.md` with local backend + frontend running.
2. Keep the video offline on the presenter machine (not dependent on cloud streaming).
3. If live switching fails mid-demo, switch directly to the matching timestamp in the video and continue live Bangla voiceover.

---

## 6. Avoiding Misrepresentation of Simulated Data

- **Never** claim simulated Faridpur onion prices (`৳ ৪১.৮০ – ৪৬.২০`) are official DAM/DAE government prices or live market telemetry.
- **Always** point out the `সিমুলেটেড` badge and the methodology explanation (`উৎপাদন ব্যয় ও কনফিগার করা মার্জিন`).
- **Always** note when running under MSW mocks (`VITE_ENABLE_MOCKS=true`) versus local SQLite development seed data.

---

## 7. Recovery Steps After Service Restoration

Once the live backend and network are healthy again:

1. Verify backend health: `http://localhost:8000/api/v1/ready` returns `{"status":"ready"}`.
2. Stop the MSW-enabled Vite server (`Ctrl+C`), clear the mock environment variables in PowerShell, and restart clean:
   ```powershell
   Remove-Item Env:VITE_ENABLE_MOCKS -ErrorAction SilentlyContinue
   Remove-Item Env:VITE_ENABLE_MOCK_AUTH -ErrorAction SilentlyContinue
   npm run dev
   ```
3. In the browser, open DevTools → Application → Service Workers → **Unregister** `mockServiceWorker.js` (if active), clear `sessionStorage` (`access_token`, `refresh_token`, `swachchhohat_dev_mock_role`), and reload `http://localhost:5173`.
4. Confirm real API calls reach `http://localhost:8000/api/v1/*` and sign in with a valid seeded backend account.
