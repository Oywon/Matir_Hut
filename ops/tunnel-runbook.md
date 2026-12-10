# ShwachhaHut (স্বচ্ছহাট) — Secure Demo Tunnel Runbook

> **Purpose:** Safely expose the local frontend preview/demo URL over HTTPS to remote reviewers during a live demonstration **without** exposing databases, internal automation services, LLM endpoints, or secrets.
> **Warning:** Do **NOT** leave a tunnel running after the demonstration, and do **NOT** expose internal services listed in Section 2.

---

## 1. Prerequisites & Verification

1. **Local App Running:**
   - Frontend running on `http://localhost:5173` (`npm run dev`), which proxies `/api/*` to `http://localhost:8000` via `vite.config.ts`.
   - Backend running on `http://localhost:8000` (`uvicorn app.main:app --reload`) **or** frontend in MSW dev mock mode.
2. **Tunnel Tool Installed (Choose One):**
   - **Cloudflare Tunnel (`cloudflared`):** Recommended for zero-interstitial HTTPS quick tunnels (`cloudflared tunnel --url http://localhost:5173`) or authenticated named tunnels with Cloudflare Access.
   - **ngrok:** Supported alternative (`ngrok http 5173 --host-header=rewrite`). Note that ngrok free tier shows an interstitial warning page to first-time visitors.
3. **Host Header Note for Vite:**
   - Vite dev server rejects unknown `Host` headers by default unless configured or rewritten. With `cloudflared` (`--http-host-header localhost:5173`) or `ngrok` (`--host-header="localhost:5173"`), ensure Vite receives a valid host header or use a restricted preview setup without opening `0.0.0.0` unnecessarily.

---

## 2. STRICT EXPOSURE RESTRICTIONS (NEVER EXPOSE)

Under **NO** circumstances expose any of the following over a tunnel, public port, or reverse proxy:

| Service / Asset | Port / Path | Reason |
|---|---|---|
| PostgreSQL database | Port `5432` | Direct database access / data exfiltration risk |
| n8n workflow automation | Port `5678` | Internal webhook automation & credentials |
| Ollama local LLM | Port `11434` | Unauthenticated local model inference endpoint |
| MCP server | Port `8766` | Local developer/agent MCP interface |
| Internal scheduler route | `/api/v1/internal/*` (e.g. `/api/v1/internal/jobs/unconfirmed-lots`) | Protected by `INTERNAL_API_KEY`; internal-only job trigger |
| Database admin UIs / SQLite files | `swachchhohat.db`, pgAdmin, Adminer, etc. | Direct data & schema exposure |
| Secrets & `.env` files | `.env`, `backend/.env`, `SECRET_KEY`, `INTERNAL_API_KEY`, S3/SMS keys | Credential compromise |

- **Expose ONLY** the frontend port (`5173`), which routes `/api/v1/*` through Vite's proxy (`vite.config.ts`). Do **not** open separate tunnels to `8000`, `5432`, `5678`, `11434`, or `8766`.
- Do **not** disable authentication, role checks, or rate limiting to make the demo easier.

---

## 3. Secure Tunnel Configuration

### Option A: Cloudflare Tunnel (Recommended)
1. **Quick HTTPS Tunnel (ephemeral URL, no account required):**
   ```powershell
   cloudflared tunnel --url http://localhost:5173 --http-host-header localhost:5173
   ```
   - Provides automatic **HTTPS** (`https://<random-subdomain>.trycloudflare.com`).
2. **Hardened Named Tunnel with Access Control (if using a Cloudflare account):**
   - Point the tunnel ingress solely to `http://localhost:5173`.
   - Protect the hostname with **Cloudflare Access** (email OTP / allowlisted reviewer emails) so unauthorized internet scanners cannot reach the demo environment.

### Option B: ngrok (With Access Control)
1. Authenticate ngrok with your account token (kept in ngrok's local user config, never committed to git).
2. Start an HTTPS-only tunnel restricted to localhost frontend port `5173`:
   ```powershell
   ngrok http 5173 --host-header="localhost:5173"
   ```
   - If your ngrok plan supports basic auth or IP restrictions, enable them (e.g. `--basic-auth="reviewer:<strong-one-time-pass>"`) before sharing the URL.

---

## 4. HTTPS, CORS & Environment Protection

1. **HTTPS Requirement:** Always share only the `https://` tunnel URL; never pass bearer tokens or OTPs over plain `http://` across public networks.
2. **Same-Origin API Routing (Zero Extra CORS Needed):**
   - Frontend calls `/api/v1` (same origin via `API_BASE_URL` default in `src/api/endpoints.ts`).
   - Vite proxies `/api` to `http://localhost:8000` (`vite.config.ts`), so browser requests remain same-origin on the HTTPS tunnel URL.
   - Keep `CORS_ORIGINS` in `backend/.env` strictly restricted (e.g. `http://localhost:5173`); do **not** set `CORS_ORIGINS=*`.
3. **Environment Variable Protection:**
   - Never run tunnels with `VITE_ENABLE_MOCK_AUTH=true` if presenting to untrusted external audiences unless explicitly intended as a sandboxed UI-only demo, and never pass `SECRET_KEY`, `DATABASE_URL`, or `INTERNAL_API_KEY` into `VITE_*` variables (which are bundled into client JS!).
   - Keep `backend/.env` and any local `.env.local` untracked in git (`.gitignore`).

---

## 5. Endpoint Verification After Starting Tunnel

Before sharing the tunnel link:

1. Open the `https://...` tunnel URL in an incognito browser window.
2. Confirm the SwachchhoHat landing page loads over HTTPS with `সিমুলেটেড / ডেমো তথ্য` visible.
3. Verify `/api/v1/health` through the tunnel returns `{"status":"alive"}` (or MSW intercepts cleanly in mock mode).
4. Confirm protected routes (e.g., `/admin`, `/farmer/sale`) still redirect unauthenticated users to `/login`.
5. Confirm blocked ports (`5432`, `5678`, `11434`, `8766`) are **not** exposed on any public URL.

---

## 6. Stopping the Tunnel & Rollback

### Stop Immediately After Demo
1. Press `Ctrl+C` in the `cloudflared` or `ngrok` terminal window.
2. Verify no background tunnel process remains running:
   ```powershell
   Get-Process cloudflared, ngrok -ErrorAction SilentlyContinue
   ```
   If any process remains, stop it cleanly (`Stop-Process -Name cloudflared` / `Stop-Process -Name ngrok`).

### Rollback (If Misconfigured or Unexpectedly Accessed)
1. Terminate the tunnel process immediately (`Stop-Process`).
2. Rotate any temporary `DEMO_PASSWORD`, `SECRET_KEY`, or `INTERNAL_API_KEY` in `backend/.env` if sensitive data or unexpected traffic occurred.
3. Review backend logs and audit logs (`python -m app.verify_audit` from `backend/`) if connected to a persistent database.

---

## 7. Post-Demo Security Checklist

- [ ] Tunnel process (`cloudflared` / `ngrok`) terminated and verified stopped
- [ ] Temporary tunnel URL no longer responds externally
- [ ] `backend/.env` checked: `CORS_ORIGINS` has no leftover public tunnel origins
- [ ] `VITE_ENABLE_MOCKS` and `VITE_ENABLE_MOCK_AUTH` unset if returning to normal backend work
- [ ] No secrets, `.env` files, or demo credentials committed (`git status` verified)
- [ ] Development database/session tokens cleared if sensitive test inputs were entered
