# SwachchhoHat — Full Project Status Report

**AI BuildFest · AgriSphere AI · First crop: onion**
Bangla-first agricultural market transparency platform

> **Evidence date:** repository state on branch `develop` at commit `ad4aaa8`.
> All figures below are measured from the working tree, not estimated.

---

## 1. What this project is

A platform that gives onion farmers a defensible price, records every sale as a lot confirmed by **both** parties, and watches for unusual holding patterns — with a human moderator making every judgement. The system never accuses anyone.

The core insight: **hoarding happens after the sale**, in the buyer's warehouse, where nothing is visible. So recording only the farmer's price is not enough. The system follows the **lot** from farmer to buyer.

Five non-negotiable rules run through every layer of the codebase:

1. The LLM **explains**, it never **calculates** prices or alerts. Numbers come from code.
2. MCP tools are **read-only**. No tool can create, edit or delete data.
3. Alerts say "unusual pattern, please review", never "guilty".
4. All fake data is labelled **"simulated"** in the database and in the UI.
5. Public pages show **aggregates only**, never names of people or businesses.

---

## 2. Technology stack

| Layer | Technologies |
|---|---|
| **Backend** | Python · FastAPI · Pydantic · SQLAlchemy 2 · PostgreSQL 16 (pgvector-ready) · SQLite for dev · Alembic (12 revisions) |
| **Frontend** | React 19 · TypeScript · Vite 8 · Tailwind · Recharts 3 · react-i18next (Bangla default) |
| **AI** | Claude API (planned) · MCP Python SDK 2.3 · optional local Ollama · multilingual embeddings (planned) |
| **Ops** | Docker Compose (Postgres + API + MCP) · GitHub Actions CI · Cloudflare Tunnel / ngrok (planned) · n8n (planned) |
| **Security** | Argon2 password hashing · JWT access + rotating refresh tokens · SHA-256 hash-chained audit log · `hmac.compare_digest` API keys |
| **Testing** | pytest (73 passed) · Vitest (frontend, added by Mitul) · GitHub Actions on SQLite + PostgreSQL matrices |

---

## 3. How far it has actually been developed

**The backend and frontend are substantially built and running. The AI/MCP/automation layer is where this project is genuinely early.**

### Built and working

- **40 FastAPI endpoints** across auth, prices, lots, inventory, moderation, knowledge, notifications
- **17 database tables**, 12 Alembic migrations
- **3,001 lines** of backend application code across 22 modules
- **1,528 lines** of backend tests across 25 files
- **6,830 lines** of frontend across 66 files
- Audit chain (hash-linked, UPDATE/DELETE blocked), Radar screening with explainable thresholds, moderator queue, appeals, evidence packs with SHA-256 coverage, public privacy thresholds
- Two MCP servers: one public/anonymous, one authenticated with four staff tools
- Docker Compose stack, GitHub Actions CI (SQLite + PostgreSQL matrices), Swagger/OpenAPI

### Not built yet

- RAG pipeline with vector retrieval — no `doc_chunks` table, no pgvector column, no embeddings
- Bangla advisor endpoint (`POST /advisor/ask`)
- Reviewer assistant draft generation
- n8n automation flows (`automation/` does not exist)
- AI evaluation harness (`evals/` does not exist)
- LLM extraction (stretch)

---

## 4. Your role (Masterplan Section 7.3) — task-by-task status

You own `mcp_server/`, `ai/`, `prompts/`, `automation/`, `evals/results/`.
**Two of nine tasks are complete and merged.**

| Branch | Task | Status | Evidence |
|---|---|---|---|
| `ai/prompts-registry` | Versioned prompts + loader that logs prompt version on every LLM call | ✅ **Merged** (PR #3) | 13 tests |
| `ai/mcp-server` | One server, four read-only tools, Pydantic I/O, API key + role check, calls logged | 🟡 **Open PR #15, CI green** | 18 tests + smoke script |
| `ai/rag-pipeline` | Chunking, multilingual embeddings, pgvector, hybrid search, citations | ⬜ **Branch exists, no code** | — |
| `auto/n8n-flows` | Three flows: daily ingest, radar→notify, 6-hour unconfirmed-lots | ⬜ Not started | — |
| `ai/advisor` (P1) | `POST /advisor/ask` → `{answer_bn, price_range, sources, confidence, needs_human}` | ⬜ Not started | — |
| `ai/reviewer-assistant` (P1) | Neutral evidence pack draft, moderator approval required | ⬜ Not started | — |
| `ai/evals` | Regression set, citation correctness, accusatory-word scan | ⬜ Not started | — |
| `ai/extraction` (stretch) | LLM extraction with validation + one retry | ⬜ Not started | — |

### Also outstanding

- `docs/prompts-log/kabir.md` — 2–3 real prompts and results, **required for the submission form's Prompt Library section**
- `docs/knowledge/` — DAE/BARI guideline documents for RAG (supplied by Tanzil); directory does not exist yet
- `evals/inputs/*.csv` — Tanzil's labelled question set

---

## 5. Team status — everyone

| Person | Role | Status |
|---|---|---|
| **Oywon Islam** | Lead, Backend | Merged the full backend baseline (PR #1) and the `develop` integration branch. Owns migrations, `audit_log`, ops, `CODEOWNERS`. Still owes: bulk CSV, admin config versioning, hardening pass, release-candidate merge to `main` + `v1.0-rc` tag. |
| **Ahad Siddiki** | Fair-Price, Radar, Data | PR #14 open against **`main`**, not `develop` — needs a decision before merge. Delivers onion fair pricing, screening, historical replay. |
| **Mitul Kabir Badhon** | Frontend A | PR #13 merged. Farmer and buyer workflows complete, including Vitest setup and a lot timeline component. |
| **Sabbir Hossan Sani** | Frontend B | PRs #4–#11 all merged. Design system, five Recharts charts, public dashboard, moderator queue, evidence pack, authority/admin views, `/docs` page, WCAG AA polish at 375px. |
| **Tanzilur Rahman** | Research, Content, QA | No code PRs — correct for the no-code role. **Blocking two people**: the DAE/BARI knowledge documents for RAG, and the Bangla UI strings file. Also owns the demo script and manual QA checklist. |
| **You** | AI, MCP, Automation | 2 of 9 tasks merged, 1 open and green, 6 remaining. The AI layer is the single largest gap between what the masterplan describes and what the repo contains. |

---

## 6. Where it ends — the intended finish line

This is a **10-day buildathon** with a hard submission deadline. The project does not "end" as a maintained product; it ends with a demo, a submission form, and a repository that can be read and judged.

### The two milestone gates

**M1 (end of Day 5)** — login; farmer sees today's fair price with its explanation; farmer records a sale; buyer confirms; the lot and its audit entry are visible; the public page shows today's prices.

**M2 (end of Day 7)** — a planted anomaly creates an alert; the alert appears in the moderator queue; the evidence pack opens; the moderator saves a decision; all four MCP tools respond in MCP Inspector.

> If M1 or M2 fails, the masterplan says: **stop starting new work and fix it together.**

### The submission requirements

- A video of **181 seconds or less**
- The submission forms, including the Prompt Library section
- A working repository link and a live `/docs` link
- **Everything claimed on the form must exist in the repo.** The form mentions 4 MCP tools, 1 server, a number of n8n flows, and the models used — every one of those must be real.

### The realistic Day 10 end-state

`develop` merged into `main` as a release candidate tagged `v1.0-rc`, the demo script rehearsed against a tunnel, the video recorded, forms submitted. **Production deployment is explicitly not part of the finish line** and must not be claimed.

---

## 7. The two milestone gaps, assessed honestly

### M1 — mostly there

Login works for all five roles. The fair-price band is live and explainable (38.24–42.26 BDT/kg for Faridpur Sadar onion, verified over HTTP). Farmer sale entry, buyer confirmation, the lot timeline, the audit entry and the public price page all exist and were exercised against a running stack.

**Gap:** M1 needs the flow demonstrated end to end on one screen with real data, and the public page shown against the current build.

### M2 — mostly there, and this is the strongest part of the project

Radar screening produces explainable flags with thresholds. The moderator queue, evidence packs with SHA-256 coverage, appeals, and a "verify chain" button all exist. The four MCP tools respond over the real protocol.

**Gap:** the seed data creates no anomalies, so `flags=0` and `cases=0`. M2 requires *a planted anomaly creating an alert* — **the anomaly generator is not built yet**. Also, MCP Inspector has not been clicked through by a human; the automated smoke script is the closest equivalent.

---

## 8. Prospects — what this can become

Stated as opportunity, not as something that exists today.

### If it stops at the buildathon
A credible, honest prototype and a strong submission: a working Bangla-first market transparency system with a read-only AI layer, a human-in-the-loop review boundary, and documented limitations. Judgeable on its engineering, not on its production readiness.

### If the deferred work continues
- **Phase 1** — real reference data (`districts`, `markets` tables, BBS/DAE costs for 64 districts) and a validated price model with transport, storage, shrinkage and handling.
- **Phase 2** — SMS farmer channel, so a farmer without a smartphone can get the price.
- **Phase 3** — statistical calibration of the Radar against a labelled dataset.

### The genuine long-term value
The interesting part is not the price range — it is the **lot-level audit trail with two-party confirmation**. That is a data structure nobody has for Bangladeshi agri-markets. It is what would let a regulator, a buyer cooperative or an insurer ask a question the current market cannot answer: *where did this onion actually go, and who held it?*

---

## 9. Risks that will decide the outcome

### Highest risk — scope still far exceeds the remaining time
Nine masterplan task branches exist. Two of yours are done, five frontend branches are done, the backend baseline is done — but the entire AI layer beyond the MCP server (RAG, advisor, reviewer assistant, n8n, evals) is not. The form demands a number for n8n flows and models used, so those must be real.

### Blockers owned by other people
- **Tanzil** — `docs/knowledge/` DAE/BARI documents (RAG cannot be built without them) and the Bangla strings file
- **Tanzil** — the demo script and manual QA checklist
- **Oywon** — the release-candidate merge to `main` and the `v1.0-rc` tag
- **Ahad** — PR #14 targets `main` instead of `develop`; decide before it merges

### Technical risks
- Embeddings pull in PyTorch (~2.5 GB) — the RAG design should keep the embedding backend **pluggable** so the pipeline stays testable and CI stays fast
- No `doc_chunks` table or pgvector column exists; a migration is needed and **only Oywon owns migrations**
- Radar thresholds are heuristic and not statistically calibrated — the API self-reports this, and it must not be overstated on the form

### What must not be claimed
Production deployment has not happened. SMS and object storage are mocked locally. Retrieval is lexical, not vector. Radar is uncalibrated. Public aggregates need broader privacy review. The fair-price formula is cost-plus arithmetic, not a validated economic model. The masterplan's own rule applies: **if a feature is not built, say "planned"**.

---

## 10. Recommended path to the finish

Ordered by what unblocks the most downstream work per hour.

1. **Merge PR #15 (MCP server) into `develop`.** CI is green on every matrix. This completes the M2 tool requirement and unblocks every AI task that calls tools.
2. **Get Tanzil's `docs/knowledge/` documents.** The hard external blocker — the RAG pipeline is unwritable without a corpus. Ask today.
3. **Build the n8n flows next, not the RAG.** Three JSON workflow files satisfy a form field, prove the automation claim, and need no corpus and no model. RAG is the most expensive task and the most dependent.
4. **Build RAG with a pluggable embedding backend** so a lexical fallback keeps CI fast and the vector path is opt-in. Add the `doc_chunks` migration via Oywon.
5. **Advisor and reviewer assistant** come after RAG — both are retrieval-grounded.
6. **Evals last**, but they are what makes the form numbers real, and the numbers must exist before submission.

---

## 11. Current state of the repository

### Branches

| Branch | State |
|---|---|
| `main` | 66bfaa0 — frontend RC merged |
| `develop` | ad4aaa8 — integration branch, current base |
| `ai/prompts-registry` | Merged via PR #3 |
| `ai/mcp-server` | PR #15, CI green |
| `fix/local-startup-and-build` | Merged via PR #16 |
| `ai/rag-pipeline` | Created, empty |

### Verification snapshot

```
python -m pytest backend/tests -q   → 73 passed, 5 skipped
npm run build                        → success, 344 KB JS / 24.76 KB CSS
GET /api/v1/health                   → {"status":"alive"}
GET /api/v1/ready                    → {"status":"ready"}
GET http://localhost:5173/           → HTTP 200, Bangla app shell renders
Login verified for farmer, moderator, admin
PR #15 checks                         → 8/8 success on SQLite + PostgreSQL
```

### Two fixes made this session (both merged)

1. **The settings model no longer rejects undeclared environment variables.** `backend/.env` declares `DB_POOL_SIZE`, `OLLAMA_TIMEOUT_SECONDS`, `EVIDENCE_S3_REGION` etc. that the app reads directly with `os.getenv`. Pydantic rejected them, so the module raised at import time and **the backend would not start at all** — the API, the seeder, the MCP server, and pytest from `backend/`. Fixed with `extra="ignore"` plus a regression test that fails without it.
2. **The test conftest puts the repository root on `sys.path`** so CI — which runs pytest with `working-directory: backend` — can import `mcp_server`, which lives at the repo root per Masterplan Section 3.

---

## 12. Reference: masterplan task branches

For cross-checking progress against the original plan.

**Oywon — Backend/Ledger:** `ops/docker-compose`, `be/scaffold-db`, `be/auth-roles`, `be/lots-confirmation`, `be/audit-chain`, `be/stock-declarations`, `be/disputes-bulk` (P1), `be/admin-config` (P1), `qa/api-smoke-test`, `be/hardening`

**Ahad — Fair-Price/Radar/Data:** `data/synthetic-generator`, `radar/price-ingest`, `radar/fair-price`, `radar/indicators-core`, `radar/alert-engine`, `radar/backtest`, `radar/forecast` (stretch)

**You — AI/MCP/Automation:** `ai/prompts-registry`, `ai/mcp-server`, `ai/rag-pipeline`, `auto/n8n-flows`, `ai/advisor` (P1), `ai/reviewer-assistant` (P1), `ai/evals`, `ai/extraction` (stretch)

**Mitul — Frontend A:** `fe/scaffold-i18n`, `fe/auth-onboarding`, `fe/farmer-price-sale`, `fe/buyer-flow`, `fe/lot-timeline-disputes` (P1), `fe/accessibility-lowbw` (P1), `ops/tunnel-deploy`, `bot/telegram` (stretch)

**Sabbir — Frontend B:** `fe/design-system`, `fe/charts`, `fe/public-dashboard`, `fe/moderator-queue`, `fe/evidence-pack-view`, `fe/authority-admin` (P1), `fe/docs-page`, `fe/polish`

**Tanzil — Research/Content/QA (no code):** `docs/…`, `data/raw/…`, `evals/inputs/…`, `qa/…`
