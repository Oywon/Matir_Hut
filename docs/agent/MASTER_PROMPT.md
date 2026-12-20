# Matir Hat (মাটির হাট): Production Build Master Prompt

> **Document type:** executable specification for coding agents and human reviewers
> **Product:** Matir Hat (formerly SwachchhoHat), a Bangla-first agricultural market transparency platform. First crop: onion.
> **Goal of this document:** take the project from a hackathon prototype to a deployable, production-ready application, with every decision, diagram, test and checklist spelled out so an agent can execute without guessing.
> **How to use:** save as `docs/agent/MASTER_PROMPT.md`. Paste **Section 0** as the agent's system/task prompt, and tell the agent to read the rest on demand. Give each agent exactly one work package at a time.

---

## Table of contents

0. Agent preamble (paste-able prompt)
1. Mission, non-goals, honest claims
2. Ground truth and Step 0 repository audit
3. Revision log: what changed from the earlier plan, and why
4. Operating protocol (branching, PRs, migrations, multi-agent ownership, stop conditions)
5. System architecture (context, containers, deployment topology)
6. Actors, use cases, permissions matrix
7. Delivery plan (execution order, dependency graph, timeline, exit gates)
8. Cross-cutting standards (API, errors, idempotency, i18n, logging, flags, privacy, rule enforcement)
9. WP-0 Foundations and branding
10. WP-F1 Platform and early deployment pipeline
11. WP-A Accounts and profiles
12. WP-D1 Design system and app shell
13. WP-E Task sequence, wizards, next action, lot stepper
14. WP-B Blog and community
15. WP-C Voice for low-literacy users
16. WP-D2 PWA, performance, accessibility, Process page
17. WP-F2 Production hardening and launch readiness
18. Appendices (env matrix, threat model, lexicon, number-parser cases, k6 plan, runbook and PR templates, final acceptance, glossary)

---

# 0. Agent preamble (paste-able prompt)

```
ROLE
You are a senior full-stack engineer, DevOps engineer and QA engineer working inside
an existing repository for "Matir Hat" (মাটির হাট). Your job is to extend the existing
prototype into a deployable, production-ready application. Do not rebuild from scratch.

READ FIRST
Read docs/agent/MASTER_PROMPT.md fully before writing code. Then run the Step 0 audit
(Section 2) and write docs/agent/AUDIT.md. Then post a short plan before implementing.

NON-NEGOTIABLE RULES (enforced in code, shown in UI, covered by tests)
R1 The LLM only explains. Prices, scores, alerts and every number come from code.
R2 AI-facing tools are read-only.
R3 Alerts say "unusual pattern, please review". Never "guilty", "hoarder" or similar.
R4 Simulated data is labelled simulated. Production never contains simulated rows.
R5 Public pages show aggregates only. Community uses pseudonymous handles.
R6 Privacy by default: collect the minimum, store no audio, strip EXIF, deletion works.
R7 Blog posts are experiences, not evidence. They never create Radar signals.

HOW YOU WORK
- One work package (WP) at a time, in the order given. One focused PR per WP step.
- Test first for rules, parsers and state machines. Never weaken a test to make it pass.
- Only the backend lead writes Alembic migrations. If you are not the backend lead,
  write a Migration Proposal (template in Appendix F) in the PR and stop at the boundary.
- If something is ambiguous, decide using the spec, record the decision in
  docs/agent/DECISIONS.md, and continue. Ask a human only for true blockers (Section 4.6).
- Never claim what is not built. Use "planned" for anything not in the repo.
- Never say "production ready" until the WP-F2 checklist passes on a real deployment.

OUTPUT FORMAT FOR EVERY WORK PACKAGE
1. Plan: files to touch, schema needs, risks.
2. Implementation with tests.
3. Evidence: test output, coverage delta, Lighthouse and axe results where relevant.
4. A 5-line plain-language summary of what a user can now do, with no overclaiming.
```

---

# 1. Mission, non-goals, honest claims

## 1.1 Mission

Give onion farmers a defensible price, record every sale as a lot confirmed by **both** parties, and make unusual holding patterns visible to a human moderator, while giving the community a safe place to share experience. Core insight: **hoarding happens after the sale**, in a warehouse where nothing is visible, so the system follows the **lot** (a batch of onions) from farmer to buyer to release.

## 1.2 What "production-ready" means here

A real person in Bangladesh can register on a phone, sign in, see a fair-price range with its calculation, record a sale by tapping or by voice, get a confirmation from a verified buyer, and read community posts. A moderator can review signals, and operators can deploy, monitor, back up, restore and roll back the system without heroics.

## 1.3 Honest claims (use these exact limits in all copy, docs and UI)

| Allowed claim | Forbidden claim |
|---|---|
| Makes post-sale holding visible and traceable | "Stops hoarding" |
| Gives moderators evidence faster | "Detects hoarders" |
| Fair-price band is a transparent cost-plus calculation | "Validated economic price model" |
| Radar thresholds are heuristic and uncalibrated | "AI-powered detection", "calibrated" |
| Impact numbers come from a simulation with stated assumptions | "Reduced prices by X%" |
| Hash chain makes tampering detectable | "Tamper-proof", "blockchain" |
| Voice accuracy is whatever the PR measured, on that test set | "Works for all dialects" |
| Passed the WP-F2 checklist on deployment X on date Y | "Production ready" without that evidence |

## 1.4 Non-goals (do not build unless the repo already has them)

RAG and vector search, the Bangla advisor, n8n flows, LLM extraction, payment processing, delivery logistics, native mobile apps, multi-crop support, real-time chat, and any feature that publishes an accusation about a named person or business.

---

# 2. Ground truth and Step 0 repository audit

## 2.1 Known state (from the latest project report; verify against the repo)

| Area | State |
|---|---|
| Backend | FastAPI, Pydantic, SQLAlchemy 2, PostgreSQL 16 (SQLite in dev), Alembic with 12 revisions, about 40 endpoints, 17 tables |
| Frontend | React 19, TypeScript, Vite, Tailwind, Recharts, react-i18next (Bangla default), Vitest |
| Auth | Argon2, JWT access and rotating refresh tokens, five roles |
| Integrity | SHA-256 hash-chained audit log with UPDATE and DELETE blocked, chain verification |
| Domain | Fair-price band, lots with two-party confirmation, stock declarations, Radar, moderator queue, evidence packs, appeals, public aggregates |
| AI layer | Prompt registry merged, two MCP servers (public, and staff with four read-only tools) |
| Ops | Docker Compose, GitHub Actions CI on SQLite and PostgreSQL, about 73 passing tests, Swagger |
| Mocked | SMS and object storage |
| Not built | RAG, advisor, n8n, evals, production deployment |

Treat this table as a hypothesis. Step 0 decides what is true.

## 2.2 Step 0 audit procedure (mandatory, before any feature code)

Run and record results in `docs/agent/AUDIT.md`:

```bash
git fetch --all --prune && git checkout develop && git log --oneline -20
git branch -a && gh pr list --state all --limit 30            # which WPs already merged
cd backend && python -m pytest -q                              # baseline: note passed/skipped
ls alembic/versions | wc -l                                    # migration count
python - <<'PY'                                                # endpoint inventory
from app.main import app
for r in sorted(app.routes, key=lambda r: getattr(r,"path","")): print(getattr(r,"methods",""), r.path)
PY
cd ../frontend && npm ci && npm run build && npx vitest run     # baseline build size and tests
grep -rn "os.getenv\|os.environ" backend | head -50            # env var inventory
grep -rEn "SECRET|PASSWORD|TOKEN" --include="*.py" --include="*.ts" . | head   # hardcoded secrets scan
docker compose config                                          # compose validity
```

The audit file must contain:

1. **Baseline numbers:** tests passed and skipped, bundle size (JS gzipped), endpoint count, table count.
2. **Merged-feature matrix:** for each of Price Proof, Lot Passport, tiered Radar, Holding Lens, Impact Simulator, Guided Demo, anomaly generator, mark `merged`, `open PR`, or `absent`.
3. **Risk list:** hardcoded secrets, missing indexes, N+1 queries, missing rate limits, CORS settings, debug flags.
4. **Schema needs list:** every table or column that this master prompt requires and the repo lacks (feeds the Migration Proposals).
5. **Rule coverage:** which of R1 to R7 already have an automated test, and which do not.

## 2.3 Exit criteria of Step 0

The audit is committed, the baseline tests are green, and a plan comment is posted. Only then may WP-0 begin.

---

# 3. Revision log: what changed from the earlier plan, and why

The earlier plan (WP-A to WP-F) was sound. These changes make it safer, faster to ship, and harder to break.

| # | Change | Why |
|---|---|---|
| 1 | **Added WP-0 Foundations** (branding config, error model, request ids, feature flags, i18n parity test, rule-scanner skeleton) | Every later WP depends on these. Building them first prevents five incompatible copies. |
| 2 | **Split WP-F into F1 (early) and F2 (final)** | Deploying for the first time in the last week is the classic failure. A staging environment with CI/CD must exist before accounts are built. |
| 3 | **Added a transactional outbox and a worker process** | OTP, notifications, share-card generation and deletion jobs must survive restarts and retries. Fire-and-forget calls lose messages. |
| 4 | **Added idempotency keys on all money-adjacent writes** (record sale, confirm lot, declare stock, create post) | Rural networks drop connections. A farmer retrying must not create two lots. |
| 5 | **Added an offline write queue** (IndexedDB) tied to idempotency keys | Same reason; also required for the PWA to be honest about "works offline". |
| 6 | **Audit pseudonyms with a deletable mapping table** | Account deletion must truly unlink a person while the hash chain stays valid. Storing a pseudonym in the chain and deleting the mapping achieves both. |
| 7 | **Voice: disclosed browser-STT privacy caveat, deterministic number parser, measured error rate gate** | Browser speech recognition may send audio to the browser vendor's cloud. Users must be told. LLMs must never do arithmetic (R1). |
| 8 | **Design system moved before feature UIs (WP-D1)** | WP-A, B, C and E all need the same components. D2 (PWA and performance) comes last because it needs real routes. |
| 9 | **Buyer approval gets its own state machine, evidence rules and an appeal path** | Buyers can confirm lots, so a fake buyer can fabricate a confirmed lot. Approval is a trust gate and must be auditable. |
| 10 | **Moderation of posts is itself audited and appealable** | Takedowns without reasons or appeals create their own harm and legal exposure. |
| 11 | **Threat model, SLOs, retention policy and data map are deliverables, not afterthoughts** | They drive the tests, alerts and legal drafts. |
| 12 | **Contract-first API plus schema fuzzing (Schemathesis) in CI** | Multiple agents work in parallel; the OpenAPI contract is the handshake that prevents integration breakage. |
| 13 | **Shared-phone safety** (no personal data in service-worker caches, quick logout, idle timeout) | Phones are often shared in rural households. |
| 14 | **Explicit "evidence stays separate from community"** (R7) enforced by an architectural test | The Radar must never ingest posts, likes or comments. A static import test makes this permanent. |
| 15 | **Release train with expand/contract migrations** | Makes rollbacks possible without database downgrades. |

---

# 4. Operating protocol

## 4.1 Branching and PRs

- Base branch: `develop`. Feature branches: `wp-<id>/<short-name>`, for example `wp-a/otp-login`.
- One PR per sub-step, small enough to review in 30 minutes (target under 600 changed lines excluding tests and generated files).
- Conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Squash merge.
- Never rewrite history. Never force-push shared branches.
- Release candidates: `develop` to `main` through a release PR, tagged `vX.Y.Z`.

## 4.2 Definition of done (applies to every PR)

- [ ] CI green on SQLite and PostgreSQL; the baseline tests still pass.
- [ ] New code has tests; rules, parsers and state machines have golden-case tests.
- [ ] Chain verification still detects a tampered entry.
- [ ] OpenAPI updated and the contract test passes.
- [ ] Headless browser pass over changed routes at 375 px with zero console errors.
- [ ] Accessibility scan (axe) shows zero serious or critical issues on changed routes.
- [ ] English and Bangla i18n parity test passes.
- [ ] No secrets, no simulated rows in production seeds, no `print` or `console.log` debug output.
- [ ] README or docs updated: what is **real**, **simulated**, **planned**.
- [ ] PR description filled from the template in Appendix F.

## 4.3 Migration boundary

Only the **backend lead** writes Alembic migrations. Everyone else writes a Migration Proposal and stops. Migrations must be **expand/contract** compatible: add nullable columns or new tables first; deploy code that handles both; backfill; make strict in a later release; remove old columns only a release after code stops using them.

## 4.4 Multi-agent ownership map

If several agents work in parallel, enforce file ownership to avoid conflicts.

| Agent | Owns | Must not edit |
|---|---|---|
| Backend agent | `backend/app/**`, `backend/tests/**` (not migrations unless designated lead) | `frontend/**`, `deploy/**` |
| Migration owner (human or designated agent) | `backend/alembic/versions/**` | Everything else |
| Frontend agent | `frontend/src/**`, `frontend/public/**` | `backend/**` |
| DevOps agent | `deploy/**`, `.github/workflows/**`, `Dockerfile*`, `docs/runbooks/**` | Application code |
| QA agent | `e2e/**`, `loadtest/**`, `docs/qa/**` | Application code except test hooks |
| Docs agent | `docs/**` except runbooks | Code |

**Contract handshake:** the backend agent publishes the OpenAPI delta first (a PR containing only the schema and stubs returning 501). The frontend agent generates a typed client from it. Both implement against the contract. Contract tests fail if either side drifts.

## 4.5 Decision log

Every non-obvious decision goes into `docs/agent/DECISIONS.md` using this format, then work continues:

```
## D-0007: OTP length is 6 digits
Date: 2027-01-12   WP: A   Status: accepted
Context: ...   Options: ...   Decision: ...   Consequences: ...
```

## 4.6 Stop conditions (ask a human)

Stop and ask only when: a migration is needed and you are not the backend lead; a legal or privacy interpretation is required; an external provider credential is needed; a requirement conflicts with R1 to R7; or the baseline tests fail for reasons outside your change.

---

# 5. System architecture

## 5.1 Context diagram

```mermaid
flowchart LR
    farmer["Farmer"] --> web
    buyer["Buyer"] --> web
    consumer["Consumer"] --> web
    mod["Moderator"] --> web
    auth["Authority"] --> web
    admin["Admin"] --> web
    web["Matir Hat web app and PWA"] --> api["API service"]
    api --> db[("PostgreSQL")]
    api --> cache[("Redis")]
    api --> store[("S3 compatible object storage")]
    api --> outbox["Outbox and worker"]
    outbox --> sms["SMS and OTP provider"]
    outbox --> mail["Email provider"]
    mcp["Read only MCP servers"] --> db
    llm["LLM explainer"] --> mcp
    api -. "explanations only" .-> llm
```

## 5.2 Container view

```mermaid
flowchart TB
    subgraph Edge
        caddy["Caddy reverse proxy with automatic HTTPS"]
    end
    subgraph App
        web["Static web build"]
        api["FastAPI API"]
        worker["Worker: outbox, emails, SMS, cleanup"]
        mcp["MCP server read only role"]
    end
    subgraph Data
        pg[("PostgreSQL primary")]
        redis[("Redis: rate limits, locks")]
        s3[("Object storage")]
        bak[("Encrypted backup bucket")]
    end
    caddy --> web
    caddy --> api
    api --> pg
    api --> redis
    api --> s3
    worker --> pg
    worker --> redis
    mcp --> pg
    pg --> bak
```

## 5.3 Deployment topology (provider neutral)

```mermaid
flowchart LR
    dev["Developer"] --> gh["GitHub"]
    gh --> ci["CI: lint, type, test, scan, build"]
    ci --> reg["Container registry"]
    reg --> stg["Staging host"]
    reg --> prod["Production host"]
    reg --> demo["Demo host with DEMO_MODE and own database"]
    stg --> pgs[("Staging DB")]
    prod --> pgp[("Production DB")]
    demo --> pgd[("Demo DB with simulated rows")]
```

**Environments**

| Env | Purpose | Data | Deploy trigger |
|---|---|---|---|
| dev | Local Docker Compose | Seeded, simulated | Manual |
| staging | Pre-release checks, load test, restore drill | Seeded, simulated, never real people | Merge to `develop` |
| production | Real users | Real only. `DEMO_MODE=false`. A startup check **refuses to boot** if simulated rows exist | Tag `vX.Y.Z` plus manual approval |
| demo | Pitch and judging | Simulated, `DEMO_MODE=true`, separate DB, separate domain | Manual |

**Baseline sizing for a first real deployment** (a starting point, not a capacity promise; measure with k6): API 2 vCPU and 2 GB RAM, worker 1 vCPU, managed PostgreSQL with automated backups, Redis small instance, S3-compatible bucket (private) plus CDN for approved public media.

---

# 6. Actors, use cases, permissions

## 6.1 Actors

| Actor | How they get the role | Trust level |
|---|---|---|
| Visitor | No account | Reads public aggregates, Process page, approved public posts |
| Farmer | Self-registers | Low; can record sales, read prices, post |
| Consumer | Self-registers | Low; reads aggregates, posts, comments |
| Buyer | Self-registers, then **pending until a moderator approves** | Medium after approval; can confirm lots and declare stock |
| Moderator | **Assigned by admin only** | High; reviews signals, held posts, buyer approvals |
| Authority | **Assigned by admin only** | High; sees escalated cases |
| Admin | **Created by CLI or by another admin** | Highest; manages roles, thresholds, flags |
| System | Worker and scheduled jobs | Acts only through audited service accounts |
| MCP client | API key plus role check | Read-only |

## 6.2 Use-case diagram

```mermaid
flowchart LR
    V(["Visitor"])
    F(["Farmer"])
    B(["Buyer"])
    C(["Consumer"])
    M(["Moderator"])
    A(["Authority"])
    AD(["Admin"])
    subgraph System["Matir Hat system boundary"]
        UC1(["View public aggregates"])
        UC2(["Register and sign in"])
        UC3(["View fair price with calculation"])
        UC4(["Record sale by tap or voice"])
        UC5(["Confirm or reject sale"])
        UC6(["Declare stock reason and release date"])
        UC7(["Track lot stepper and passport"])
        UC8(["Write post, like, comment, share"])
        UC9(["Report content"])
        UC10(["Review Radar signals and evidence"])
        UC11(["Approve buyer accounts"])
        UC12(["Review held and reported posts"])
        UC13(["View escalated cases"])
        UC14(["Assign roles and manage thresholds"])
        UC15(["Delete my account"])
    end
    V --> UC1
    V --> UC2
    F --> UC3
    F --> UC4
    F --> UC7
    F --> UC8
    B --> UC5
    B --> UC6
    B --> UC7
    B --> UC8
    C --> UC1
    C --> UC8
    F --> UC9
    C --> UC9
    F --> UC15
    B --> UC15
    C --> UC15
    M --> UC10
    M --> UC11
    M --> UC12
    A --> UC13
    AD --> UC14
```

## 6.3 Permissions matrix (RBAC)

`R` read, `C` create, `U` update own, `M` manage any, `-` no access. Enforce in one place (a policy module), not scattered through handlers. Every cell has a test.

| Resource | Visitor | Farmer | Buyer (pending) | Buyer (approved) | Consumer | Moderator | Authority | Admin |
|---|---|---|---|---|---|---|---|---|
| Public aggregates | R | R | R | R | R | R | R | R |
| Fair-price band | R (public district) | R | R | R | R | R | R | R |
| Sale / lot (own) | - | C,R,U | R | C,R,U | - | R | R (escalated) | R |
| Confirm a lot | - | - | **-** | **C** | - | - | - | - |
| Stock declaration | - | - | - | C,R,U | - | R | R | R |
| Radar signals | - | - | - | - | - | R,M | R (escalated) | R |
| Evidence packs | - | - | - | - | - | R,M | R (escalated) | R |
| Posts (approved) | R | R | R | R | R | R | R | R |
| Posts (own) | - | C,R,U | C,R,U | C,R,U | C,R,U | C,R,U | C,R,U | C,R,U |
| Held and reported posts | - | own only | own only | own only | own only | R,M | - | R,M |
| Buyer approvals | - | - | own status | own status | - | R,M | - | R,M |
| Role assignment | - | - | - | - | - | - | - | M |
| Thresholds and flags | - | - | - | - | - | R | R | M |
| Audit log | - | - | - | - | - | R | R | R |

**Escalation test (mandatory):** for every row, an automated test calls the endpoint with every role and asserts the exact allowed and denied outcome (403 for authenticated-but-denied, 401 for anonymous).

---

# 7. Delivery plan

## 7.1 Execution order (and why)

1. **WP-0** Foundations and branding
2. **WP-F1** Platform: staging, CI/CD, containers, Redis, object storage (deploy early)
3. **WP-A** Accounts and profiles (identity underpins everything)
4. **WP-D1** Design system and app shell
5. **WP-E** Wizards, next action, lot stepper, notifications
6. **WP-B** Blog and community
7. **WP-C** Voice
8. **WP-D2** PWA, performance, accessibility, Process page
9. **WP-F2** Hardening, restore drill, load test, legal drafts, launch checklist

## 7.2 Dependency graph

```mermaid
flowchart TD
    A0["WP-0 Foundations"] --> F1["WP-F1 Platform and staging"]
    A0 --> WA["WP-A Accounts"]
    F1 --> WA
    WA --> D1["WP-D1 Design system"]
    WA --> WE["WP-E Wizards and next action"]
    D1 --> WE
    D1 --> WB["WP-B Blog"]
    WA --> WB
    WE --> WC["WP-C Voice"]
    D1 --> WC
    WB --> D2["WP-D2 PWA and performance"]
    WC --> D2
    WE --> D2
    D2 --> F2["WP-F2 Hardening and launch"]
    WB --> F2
```

## 7.3 Timeline (illustrative; adjust the start date)

```mermaid
gantt
    title Matir Hat production plan
    dateFormat YYYY-MM-DD
    axisFormat %d %b
    section Foundation
    Step 0 audit              :a0, 2027-01-04, 2d
    WP-0 Foundations          :a1, after a0, 4d
    WP-F1 Platform staging    :f1, after a1, 6d
    section Identity
    WP-A Accounts             :wa, after f1, 10d
    WP-D1 Design system       :d1, after a1, 8d
    section Product
    WP-E Wizards and lots     :we, after wa, 8d
    WP-B Blog and community   :wb, after we, 10d
    WP-C Voice                :wc, after we, 8d
    section Polish and launch
    WP-D2 PWA and perf        :d2, after wb, 6d
    WP-F2 Hardening           :f2, after d2, 8d
    Launch checklist and tag  :milestone, after f2, 0d
```

## 7.4 Exit gates (do not start the next WP until the gate passes)

| Gate | After | Evidence required |
|---|---|---|
| G0 | Step 0 and WP-0 | AUDIT.md committed, baseline tests green, feature flags and error model merged, branding by config only |
| G1 | WP-F1 | A merge to `develop` deploys to staging automatically; staging health and readiness green; `.env.example` complete |
| G2 | WP-A | A real phone can register, verify OTP, sign in, refresh, log out all devices, delete the account; chain still verifies |
| G3 | WP-E | A farmer completes sale recording as a wizard; a buyer confirms; the stepper and notifications update; next-action golden tests pass |
| G4 | WP-B | Held, reported and takedown flows work end to end; EXIF test passes; no real names in any public payload |
| G5 | WP-C | Voice evaluation report with 50 utterances committed; confirmation gate test passes |
| G6 | WP-D2 | Lighthouse mobile at least 90 for performance and accessibility on main routes; JS under 250 KB gzipped initial |
| G7 | WP-F2 | Restore drill run and logged; k6 baseline report committed; production boot check refuses simulated rows; legal pages drafted |

---

# 8. Cross-cutting standards

## 8.1 API conventions

- Base path `/api/v1`. Resource nouns, plural. JSON only.
- **Errors use RFC 7807 problem details** (`application/problem+json`):

```json
{
  "type": "https://matirhat.example/problems/validation",
  "title": "Validation failed",
  "status": 422,
  "code": "VALIDATION_ERROR",
  "detail": "quantity_kg must be greater than 0",
  "request_id": "01JABCDEF...",
  "errors": [{"field": "quantity_kg", "message_key": "errors.quantity.positive"}]
}
```

- Every error has a stable `code` and an i18n `message_key`; the frontend renders human Bangla text from the key, never the raw `detail`.
- **Pagination:** cursor-based (`?limit=20&cursor=...`), responses `{items, next_cursor}`. Max limit 100.
- **Idempotency:** header `Idempotency-Key: <uuid>` required on `POST /sales`, `POST /lots/{id}/confirm`, `POST /lots/{id}/declare`, `POST /posts`, `POST /comments`. Server stores key, request hash and response for 24 hours; a repeat with the same key and body returns the stored response; same key with a different body returns 422 `IDEMPOTENCY_MISMATCH`.
- **Versioning:** additive changes only inside `v1`. Breaking changes create `v2`.
- **Request id:** accept `X-Request-ID` or generate a ULID; echo it in the response header, logs and error bodies.
- **Time:** store UTC, return ISO 8601. Display in `Asia/Dhaka`.
- **Money and quantity:** `Decimal` in Python, strings in JSON for money; BDT per kg; quantity in kg.

## 8.2 Idempotent write sequence

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as Database
    C->>A: POST /sales with Idempotency-Key K
    A->>D: SELECT key K
    alt key not found
        A->>D: BEGIN, insert key K with request hash
        A->>D: insert sale and audit entry and outbox row
        A->>D: store response for K, COMMIT
        A-->>C: 201 Created
    else key found and same body
        A-->>C: 201 stored response replayed
    else key found and different body
        A-->>C: 422 IDEMPOTENCY_MISMATCH
    end
    Note over C,A: Network drop then retry with the same K never creates a second lot
```

## 8.3 Transactional outbox

Any side effect (SMS, email, in-app notification fan-out, share-card refresh, deletion job) is written as a row in `outbox` **inside the same database transaction** as the business change. The worker polls (`SELECT ... FOR UPDATE SKIP LOCKED`), sends, and marks `sent` or schedules a retry.

```mermaid
stateDiagram-v2
    [*] --> pending : row inserted in same transaction
    pending --> processing : worker locks row
    processing --> sent : provider accepted
    processing --> retry_wait : transient failure
    retry_wait --> processing : backoff elapsed
    processing --> dead : max attempts reached
    dead --> pending : operator requeues
    sent --> [*]
```

Retry schedule: 30 s, 2 min, 10 min, 1 h, 6 h; max 6 attempts. Dead rows raise an alert. Messages carry a `dedupe_key` so a retried send is not delivered twice.

## 8.4 Internationalisation

- All user-facing text lives in i18n files. **No hardcoded strings** in components (lint rule).
- Keys are namespaced: `auth.login.title`, `errors.quantity.positive`, `lot.status.in_storage`.
- Bangla is the default; English is parity. **CI test fails on any key missing in either language** and on any unused key.
- Dates, numbers and currency use `Intl` with `bn-BD` and `en-BD`. Support Bangla digits in display; accept both digit sets in inputs.
- Brand strings come from one config: `BRAND_NAME_BN=মাটির হাট`, `BRAND_NAME_EN=Matir Hat`. Do not rename packages, repo or git history.

## 8.5 Logging, metrics, tracing

- Structured JSON logs: `ts, level, request_id, user_pseudonym, role, route, status, latency_ms`. **Never log** passwords, OTPs, tokens, phone numbers, full emails or request bodies of auth endpoints. A log-scrubbing test greps captured logs for those patterns.
- Metrics (Prometheus format on a protected `/metrics`): request count and latency histogram by route, error rate, outbox depth and age, DB pool usage, login failures, OTP sends, held posts, queue sizes.
- Error tracking via a Sentry-compatible SDK (DSN from env, disabled when empty).

## 8.6 Feature flags

A `feature_flags` table plus env defaults, cached for 30 seconds. Flags: `VOICE_SERVER_STT`, `SMS_ENABLED`, `COMMUNITY_ENABLED`, `BUYER_APPROVAL_REQUIRED` (default true), `DEMO_MODE` (env only, never a DB flag). Every flag has an owner, a default, and a removal date in `docs/flags.md`.

## 8.7 Privacy by default (R6)

- Collect the minimum: phone or email, handle, role, district, language. No date of birth, no national ID, no precise location.
- Avatars: choose from built-in illustrations by default; uploaded avatars go through the image pipeline.
- No audio stored. Photos have EXIF stripped. IPs are kept only in rate-limit counters (TTL) and short-lived security logs (30 days).
- A **data map** (`docs/privacy/DATA_MAP.md`) lists every field, purpose, retention and deletion behaviour. A test fails if a new column lacks an entry.

## 8.8 Rule enforcement tests (R1 to R7), required in WP-0 and kept green forever

| Rule | Automated check |
|---|---|
| R1 | Static test: no module that calls an LLM may import price or alert calculation functions' internals; explainer inputs are precomputed dataclasses. Voice code never calls an LLM for numbers. |
| R2 | MCP tool registry test: every tool is annotated read-only; the MCP DB role has only `SELECT` (integration test attempts an `INSERT` and expects a permission error). |
| R3 | Scanner (Appendix C) runs over API fixtures, i18n files and templates; build fails on accusatory lexicon hits outside an allowlist file. |
| R4 | Boot check: in production mode, `SELECT count(*) FROM <tables> WHERE simulated = true` must be 0 or the app refuses to start. UI badge shown whenever `DEMO_MODE=true`. |
| R5 | Public endpoints serializer test: payload keys allowlist; regression test searches payloads for seeded real-looking names and phone patterns. |
| R6 | Deletion test, EXIF test, log-scrub test, data-map completeness test. |
| R7 | Architecture test: modules `radar`, `evidence`, `signals` must not import `community`, `posts`, `comments`, `likes`; a DB trigger or test asserts no foreign key from signals to posts. |

---

# 9. WP-0 Foundations and branding

## 9.1 Goal

Create the shared plumbing so every later WP builds on the same conventions.

## 9.2 Tasks

1. **Branding config.** `backend/app/core/brand.py` and `frontend/src/config/brand.ts` read `BRAND_NAME_BN`, `BRAND_NAME_EN`, `BRAND_TAGLINE_*`, `SUPPORT_EMAIL`. Replace user-facing occurrences of SwachchhoHat and স্বচ্ছহাট through i18n keys only. Add a grep test that fails on the old brand in `frontend/src` and i18n files (allowlist: `CHANGELOG`, `docs/history`).
2. **Error model.** Implement the problem+json exception handlers, a catalogue of error codes in `backend/app/core/errors.py`, and the matching `errors.*` i18n keys in both languages.
3. **Request id middleware** and structured logging with the scrubber.
4. **Settings.** One `Settings` class (Pydantic) with required vs optional env vars, `extra="ignore"`, `ENV` in `{dev, staging, production, demo}`, and a **boot validator** (Section 8.8 R4; also refuses production with `DEBUG=true`, weak `SECRET_KEY`, or wildcard CORS).
5. **Feature flags** module and table proposal (Migration Proposal).
6. **Idempotency** middleware or dependency and table proposal.
7. **Outbox** table proposal and a no-op worker entrypoint (`python -m app.worker`).
8. **Policy module** for RBAC (Section 6.3) with a table-driven test.
9. **i18n parity test** and unused-key test in the frontend CI.
10. **Rule scanner skeleton** (Appendix C) with the English and Bangla lexicon files and a `scan_text()` API, used by later WPs.
11. **Architecture tests** (R1, R2, R7) using import-graph assertions.
12. **Typed API client generation** from OpenAPI (`openapi-typescript`), committed script and CI drift check.

## 9.3 Activity: application boot

```mermaid
flowchart TD
    S(["Start"]) --> L["Load settings from environment"]
    L --> V{"Settings valid?"}
    V -- "no" --> X1["Exit with clear error"]
    V -- "yes" --> E{"ENV is production?"}
    E -- "yes" --> P1{"DEBUG off, strong secret, strict CORS?"}
    P1 -- "no" --> X2["Refuse to boot"]
    P1 -- "yes" --> P2{"Any simulated rows in database?"}
    P2 -- "yes" --> X3["Refuse to boot and log R4 violation"]
    P2 -- "no" --> M["Run readiness checks: DB, Redis, storage"]
    E -- "no" --> M
    M --> R{"All ready?"}
    R -- "no" --> W["Report not ready on /ready"]
    R -- "yes" --> G(["Serve traffic"])
```

## 9.4 Definition of done (WP-0)

All twelve tasks merged; G0 evidence committed; no hardcoded user-facing strings; the old brand name appears nowhere user-facing.

---

# 10. WP-F1 Platform and early deployment pipeline

## 10.1 Goal

A merge to `develop` produces running software on a real staging URL with HTTPS, before any large feature is built.

## 10.2 Deliverables

1. **Images:** `deploy/Dockerfile.api` (multi-stage, non-root, read-only filesystem compatible, healthcheck), `deploy/Dockerfile.web` (build then serve static through Caddy), `deploy/Dockerfile.worker` (same base as API, different command).
2. **Compose files:** `deploy/compose.dev.yml`, `deploy/compose.staging.yml`, `deploy/compose.prod.yml`, `deploy/compose.demo.yml`. Services: caddy, api, worker, postgres (dev and demo only; managed in staging and production if available), redis, minio (dev only), mcp.
3. **Caddyfile** with automatic HTTPS, gzip and zstd, HTTP/2 and HTTP/3, security headers, `/api` proxy, static cache headers (immutable for hashed assets, `no-cache` for `index.html`), and a `/share/*` route proxied to the API.
4. **CI/CD** (Section 10.4) in `.github/workflows/`.
5. **Secrets handling:** GitHub environment secrets for CI; on the host, a `.env` file with mode 600 or Docker secrets. Nothing secret in the repo. `gitleaks` in CI.
6. **`.env.example`** documented per Appendix A, with comments for every variable.
7. **Health endpoints:** `/api/v1/health` (liveness, no dependencies) and `/api/v1/ready` (DB, Redis, storage reachable, migrations at head).
8. **Runbook v0:** `docs/runbooks/deploy.md` (first-time setup, deploy, rollback).

## 10.3 Database roles (least privilege)

| Role | Used by | Privileges |
|---|---|---|
| `mh_owner` | Migrations only | DDL |
| `mh_app` | API and worker | `SELECT, INSERT, UPDATE, DELETE` on app tables; **no** `UPDATE/DELETE` on `audit_log` (the existing block stays) |
| `mh_mcp_ro` | MCP servers | `SELECT` on an allowlisted set of views only |
| `mh_backup` | Backup job | `SELECT` (or replication) only |

## 10.4 CI/CD pipeline (activity diagram)

```mermaid
flowchart TD
    PR(["Pull request"]) --> J1["Lint: ruff, eslint"]
    J1 --> J2["Types: mypy, tsc"]
    J2 --> J3["Tests: backend on SQLite and PostgreSQL, frontend Vitest"]
    J3 --> J4["Contract: OpenAPI drift and Schemathesis"]
    J4 --> J5["Security: pip-audit, npm audit, gitleaks, Trivy image scan"]
    J5 --> J6["E2E: Playwright at 375 px, axe"]
    J6 --> OK{"All green?"}
    OK -- "no" --> FIX["Block merge"]
    OK -- "yes" --> MG["Merge to develop"]
    MG --> B1["Build images tagged with git sha"]
    B1 --> B2["Push to registry"]
    B2 --> D1["Deploy to staging"]
    D1 --> D2["Run migrations as one-off job"]
    D2 --> D3["Smoke tests against staging URL"]
    D3 --> TG{"Release tag vX.Y.Z pushed?"}
    TG -- "no" --> END1(["Stay on staging"])
    TG -- "yes" --> AP["Manual approval gate"]
    AP --> D4["Deploy to production with the same image sha"]
    D4 --> D5["Migrations, then rolling restart, then smoke tests"]
    D5 --> D6{"Smoke passed?"}
    D6 -- "no" --> RB["Automatic rollback to previous sha"]
    D6 -- "yes" --> END2(["Release complete"])
```

## 10.5 Release sequence (sequence diagram)

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant GH as GitHub Actions
    participant Reg as Registry
    participant Host as Production host
    participant DB as Database
    Dev->>GH: push tag v1.2.0
    GH->>GH: run full pipeline on the tagged commit
    GH->>Reg: push images sha-abc123
    GH->>GH: wait for manual approval
    GH->>Host: ssh deploy: pull sha-abc123
    Host->>DB: run migrations as one-off container
    Host->>Host: start new api and worker containers
    Host->>Host: wait for /ready on new containers
    Host->>Host: switch Caddy upstream to new api
    Host->>Host: stop old containers after drain 30 s
    GH->>Host: smoke tests on public URL
    alt smoke fails
        GH->>Host: redeploy previous sha
        GH->>Dev: notify rollback with logs
    else smoke passes
        GH->>Dev: notify success
    end
```

## 10.6 Rollback plan

- Images are immutable and tagged by git sha. Rollback means redeploying the previous sha.
- Migrations follow expand/contract, so the previous code works against the new schema. **Do not run down-migrations in production**; fix forward.
- Every release PR lists its migrations and whether each is backward compatible.

## 10.7 Definition of done (WP-F1)

G1 evidence: a screenshot or log of an automatic staging deploy from a merge, `/ready` green, HTTPS certificate valid, `.env.example` complete, runbook v0 reviewed.

---

# 11. WP-A Accounts and profiles ("everyone can log in")

## 11.1 Goal

Real people can create accounts safely, prove control of a phone or email, sign in on any device, manage sessions, and delete their account, while privileged roles can never be self-selected.

## 11.2 User stories

- As a **farmer**, I register with my phone number, receive a one-time code, pick my district, and start using the app within two minutes.
- As a **buyer**, I register and see "waiting for approval"; once approved I can confirm lots.
- As a **consumer**, I register with email or phone and can read and post.
- As an **admin**, I assign moderator and authority roles through an admin screen or CLI, with every assignment audited.
- As **any user**, I can view my sessions, log out everywhere, change my public handle, and delete my account.

## 11.3 Data model (propose via Migration Proposal; extend, do not break existing `users`)

```mermaid
erDiagram
    USERS ||--o{ USER_IDENTITIES : has
    USERS ||--o{ AUTH_SESSIONS : opens
    USERS ||--|| PROFILES : has
    USERS ||--o| BUYER_VERIFICATIONS : requests
    USERS ||--o| ACTOR_PSEUDONYMS : maps
    USERS ||--o{ DELETION_REQUESTS : files
    USER_IDENTITIES ||--o{ OTP_CHALLENGES : verifies
    AUTH_SESSIONS ||--o{ REFRESH_TOKENS : rotates

    USERS {
        uuid id PK
        string role
        string status
        string password_hash
        datetime created_at
        datetime deleted_at
    }
    USER_IDENTITIES {
        uuid id PK
        uuid user_id FK
        string kind
        string value_normalized
        string value_hash
        boolean verified
        datetime verified_at
    }
    OTP_CHALLENGES {
        uuid id PK
        uuid identity_id FK
        string code_hmac
        string purpose
        int attempts
        datetime expires_at
        datetime consumed_at
    }
    AUTH_SESSIONS {
        uuid id PK
        uuid user_id FK
        string device_label
        datetime created_at
        datetime last_seen_at
        datetime revoked_at
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid session_id FK
        string token_hash
        uuid family_id
        datetime expires_at
        datetime used_at
    }
    PROFILES {
        uuid user_id PK
        string handle
        string district_id
        string language
        string avatar_key
        boolean show_district
        boolean show_role
    }
    BUYER_VERIFICATIONS {
        uuid id PK
        uuid user_id FK
        string status
        string note
        uuid reviewed_by
        datetime reviewed_at
    }
    ACTOR_PSEUDONYMS {
        uuid user_id PK
        uuid pseudonym UK
    }
    DELETION_REQUESTS {
        uuid id PK
        uuid user_id FK
        datetime requested_at
        datetime execute_after
        datetime executed_at
        datetime cancelled_at
    }
```

Notes: store phone numbers **normalised to E.164** (`+8801XXXXXXXXX`) and also a keyed hash (`value_hash` = HMAC-SHA256 with a server pepper) used for lookups and uniqueness; the plain value is encrypted at rest (application-level, key from env) or at least access-restricted. `audit_log` gets an `actor_pseudonym` column (nullable) and role; new entries write the pseudonym, never the user id.

## 11.4 API

| Method and path | Auth | Purpose and rules |
|---|---|---|
| `POST /auth/register` | none | Body: `identity` (phone or email), `password`, `role` in `{farmer, buyer, consumer}` only, `district_id`. Any other role value returns 422. Creates user `unverified` and sends OTP via outbox. Response is identical whether or not the identity exists (no enumeration). |
| `POST /auth/otp/verify` | none | `identity`, `code`, `purpose`. Marks identity verified; farmer and consumer become `active`; buyer becomes `active` with `buyer_status=pending`. |
| `POST /auth/otp/resend` | none | Cooldown 60 s; per-identity daily cap 5; per-IP cap. |
| `POST /auth/login` | none | `identity` + `password`. Returns access token (body) and sets refresh cookie. |
| `POST /auth/refresh` | refresh cookie | Rotates refresh token; reuse of a used token revokes the whole family. |
| `POST /auth/logout` | access | Revokes current session. |
| `POST /auth/logout-all` | access | Revokes all sessions. |
| `GET /auth/sessions` | access | List devices (label, last seen, current flag). |
| `DELETE /auth/sessions/{id}` | access | Revoke one. |
| `POST /auth/password/forgot` | none | Always returns 202. Sends OTP or link via outbox if the identity exists. |
| `POST /auth/password/reset` | none | `identity`, `code`, `new_password`. Revokes all sessions. |
| `GET /me`, `PATCH /me` | access | Profile fields; handle change limited to once per 30 days and must pass the scanner. |
| `POST /me/avatar` | access | Image pipeline (Section 14.5). |
| `POST /me/delete-request` | access | Requires password re-entry. Starts 7-day grace. |
| `DELETE /me/delete-request` | access | Cancels during grace (also cancelled automatically by a successful login). |
| `GET /admin/users`, `POST /admin/users/{id}/role` | admin | Assign `moderator` or `authority`. Audited. Cannot demote the last admin. |
| `GET /moderation/buyer-approvals`, `POST /moderation/buyer-approvals/{id}/decision` | moderator, admin | Approve or reject with a reason; audited. |
| CLI `python -m app.cli create-admin` | host shell | Creates the first admin; prompts for password; refuses if called non-interactively without `--allow-script`. |

## 11.5 Token and session design

- **Access token:** JWT, 15 minutes, stored **in memory only** on the client. Claims: `sub` (user id), `role`, `sid` (session id), `buyer_status`, `iat`, `exp`. No personal data inside.
- **Refresh token:** opaque random 256-bit value, stored **hashed**; sent as `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` cookie; 30-day sliding expiry; rotated on every use.
- **Reuse detection:** every refresh token belongs to a `family_id`. Presenting a token that was already used revokes the family and the session, and raises a security log event.
- **CSRF:** the access token is a bearer header (not cookie-based), so protected APIs are not CSRF-exposed. The refresh endpoint is the only cookie-authenticated route: require `SameSite=Strict`, a custom header `X-Requested-With: matirhat`, and an `Origin` allowlist check. Document this in `docs/security/SESSIONS.md`.
- **Shared phones:** idle timeout 30 minutes for `moderator`, `authority`, `admin`; a visible "log out" on every screen; the service worker never caches personal responses.

## 11.6 Sequence: registration and OTP

```mermaid
sequenceDiagram
    participant U as User
    participant W as Web app
    participant A as API
    participant R as Redis
    participant D as Database
    participant O as Outbox worker
    participant S as SMS provider
    U->>W: enter phone, password, role, district
    W->>A: POST /auth/register
    A->>R: check rate limits for ip and phone
    A->>D: create user unverified, identity unverified, OTP challenge with HMAC of code
    A->>D: insert outbox row for the SMS
    A-->>W: 202 same response for new or existing identity
    O->>D: lock outbox row
    O->>S: send code
    S-->>U: SMS with 6 digit code
    U->>W: enter code
    W->>A: POST /auth/otp/verify
    A->>D: compare HMAC, attempts below 5, not expired
    alt valid
        A->>D: identity verified, user active
        A-->>W: 200 and tokens
    else invalid
        A->>D: attempts plus 1
        A-->>W: 400 OTP_INVALID with attempts left
    end
```

## 11.7 Timing: OTP and lockout

```
OTP lifetime
t=0s        t=60s               t=300s
|-- code issued --|-- resend allowed --|-- code expires --|
   (attempts max 5)   (max 5 sends per identity per 24h)

Login failure backoff (per identity and per IP, whichever is stricter)
failure #   1   2   3   4    5     6     7      8+
lock for    0   0   0   0   1 min 2 min 4 min  8, 15 min cap
Reset the counter after a successful login or 30 minutes of quiet.
Responses never reveal whether the identity exists; a locked account returns the same
generic message with a Retry-After header.
```

Rate-limit tiers (Redis, sliding window):

| Endpoint group | Limit |
|---|---|
| `POST /auth/login` | 10 per 10 min per IP, plus lockout per identity |
| `POST /auth/register` | 5 per hour per IP; 3 per day per device cookie |
| OTP send | 5 per 24 h per identity; 20 per hour per IP; global daily SMS budget with an alert at 80% (SMS pumping defence) |
| Authenticated reads | 300 per minute per user |
| Authenticated writes | 60 per minute per user |
| Public reads | 120 per minute per IP |

## 11.8 Sequence: login and refresh rotation with reuse detection

```mermaid
sequenceDiagram
    participant W as Web app
    participant A as API
    participant D as Database
    W->>A: POST /auth/login identity and password
    A->>D: verify Argon2 hash, check lockout
    A->>D: create session S1 and refresh token T1 in family F
    A-->>W: access token and cookie T1
    Note over W: 15 minutes later the access token expires
    W->>A: POST /auth/refresh with T1
    A->>D: T1 valid and unused, mark used, issue T2 in family F
    A-->>W: new access token and cookie T2
    Note over W,A: Attacker replays the stolen old token T1
    W->>A: POST /auth/refresh with T1
    A->>D: T1 already used, revoke family F and session S1
    A-->>W: 401 SESSION_REVOKED
    Note over A: Security log event written, user must sign in again
```

## 11.9 State machine: account

```mermaid
stateDiagram-v2
    [*] --> unverified : register
    unverified --> active : OTP verified
    unverified --> expired : not verified in 24 hours
    active --> locked : repeated login failures
    locked --> active : backoff elapsed
    active --> suspended : admin action with reason
    suspended --> active : admin reinstates
    active --> deletion_pending : user requests deletion
    deletion_pending --> active : cancelled or user logs in
    deletion_pending --> deleted : grace of 7 days passed and job ran
    deleted --> [*]
    expired --> [*]
```

## 11.10 State machine and abuse case: buyer approval

**Abuse case this prevents:** a malicious actor registers a fake "buyer" account and confirms a fabricated sale, producing a fake "two-party" lot that looks legitimate in the audit trail and could be used to launder a price record or frame a real farmer. Because confirmation is the trust anchor of the whole system, **unapproved buyers can create no lots and confirm none** (test: every confirm endpoint returns 403 `BUYER_NOT_APPROVED`).

```mermaid
stateDiagram-v2
    [*] --> pending : buyer verifies OTP
    pending --> approved : moderator approves
    pending --> rejected : moderator rejects with reason
    pending --> info_requested : moderator asks for more information
    info_requested --> pending : buyer replies
    rejected --> pending : buyer appeals once with new information
    approved --> suspended : moderator or admin suspends with reason
    suspended --> pending : buyer appeals
```

Approval evidence is **minimal and out-of-band**: the moderator may call the registered phone number or check a simple note (market stall or business description, district). Do not collect national ID or trade licence images in v1; record only the moderator's decision, reason code, and timestamp. Rate-limit approvals and require two-person review for the first 20 buyers in any district (configurable) to avoid a single point of compromise.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant A as API
    participant Q as Moderator queue
    participant M as Moderator
    participant O as Outbox
    B->>A: register and verify OTP
    A->>Q: create pending buyer verification
    A-->>B: waiting for approval screen
    M->>Q: open approval item
    M->>A: decision approve with reason code
    A->>A: write audit entry with moderator pseudonym
    A->>O: notification to buyer
    O-->>B: in app notice and optional SMS
    B->>A: now allowed to confirm lots
```

## 11.11 Sequence: account deletion that keeps the hash chain valid

```mermaid
sequenceDiagram
    participant U as User
    participant A as API
    participant D as Database
    participant W as Worker
    U->>A: POST /me/delete-request with password
    A->>D: create request, execute_after is now plus 7 days
    A-->>U: confirmation, cancel by signing in
    Note over U,A: If the user signs in during grace the request is cancelled
    W->>D: find requests past execute_after
    W->>D: anonymise users row, remove identities, avatar, sessions, tokens
    W->>D: soft delete posts and comments content, remove photos from storage
    W->>D: delete the actor_pseudonyms mapping row
    W->>D: leave lots and audit_log untouched
    W->>D: insert audit entry account_deleted with pseudonym and role only
    Note over D: audit_log rows are unchanged so every hash still verifies
    W->>U: final notice if an identity still existed at send time
```

Result: the audit chain keeps `actor_pseudonym` and `role`, but with the mapping row deleted, no one can link those entries to a person. Lots keep counterparties as "deleted user (farmer, Faridpur)". Document this retention basis (integrity of records) in the privacy policy draft and flag it for legal review.

## 11.12 Profile and handle rules

- **Handle:** 3 to 24 characters, `a-z 0-9 -`, unique, auto-suggested as `<role>-<district>-<4 random chars>`; must pass the lexicon scanner; no sequences of 6 or more digits (phone-number-like); no real-name lookups. Display as role plus district in Bangla, for example "কৃষক · ফরিদপুর". The user may hide district and role; the handle remains.
- **Language:** Bangla default; stored per profile.
- **Privacy toggles:** show district, show role, allow replies from everyone or only verified roles.

## 11.13 Tests (minimum)

1. Registering with `role=moderator|authority|admin` returns 422; a crafted PATCH cannot change role; the escalation test over every endpoint passes.
2. OTP: expiry, attempts limit, resend cooldown, daily cap, replay of a consumed code fails.
3. Login: lockout and backoff, uniform responses for unknown and known identities (compare response bodies and rough timing within tolerance).
4. Refresh: rotation, reuse detection revokes the family, logout-all revokes every session.
5. Password reset revokes sessions and invalidates the OTP.
6. Buyer not approved cannot confirm (403); approved can; approval writes an audit entry; rejected buyer can appeal once.
7. Deletion: grace and cancel, anonymisation completeness (no phone, email, handle, avatar remains), posts content removed, `verify_chain()` still passes, deleted user cannot sign in, mapping row gone.
8. Admin: cannot demote the last admin; role assignment is audited.
9. Log scrub: no OTP, token, phone, or password appears in captured logs.
10. Fuzz: Schemathesis on the auth endpoints finds no 500s.

## 11.14 Definition of done (WP-A)

G2: a real phone registers through a real or sandbox SMS provider on staging, signs in, refreshes, logs out everywhere, and deletes the account; the chain verifies after deletion; escalation tests and log scrub tests are green; `docs/security/SESSIONS.md` and the abuse-case note are committed.

---

# 12. WP-D1 Design system and app shell

## 12.1 Goal

One consistent, fast, accessible component set and layout so later features are assembled, not designed from zero.

## 12.2 Design principles

1. **One screen, one decision.** Never ask for two unrelated things at once.
2. **Say what happens next.** Every action ends with a clear confirmation and the next step.
3. **Bangla first, truly.** Written for Bangla reading rhythm, not translated from English.
4. **Honest by default.** The "calculated by rules" chip, the "simulated" badge and the "experience, not evidence" label are components, not afterthoughts.
5. **Works on a poor phone and a poor network.** Budget first, beauty second, then both.

## 12.3 Tokens

| Token group | Rules |
|---|---|
| Colour | Calm green and deep teal brand, amber for warning, red only for critical. All text and UI pairs meet WCAG AA (4.5:1 text, 3:1 large text and controls), checked by a script over the token table. Dark mode tokens defined alongside. |
| Typography | **Noto Sans Bengali** subset, self-hosted as WOFF2 (Bangla plus Latin plus digits only), `font-display: swap`, preloaded. Base 16 px, **line-height 1.6 or more for Bangla**, minimum body size 16 px, headings 20 to 28 px. |
| Spacing | 4 px grid. Tap targets **at least 48 by 48 px**; spacing between targets at least 8 px. |
| Radius, elevation | Small set (4, 8, 12, 16 px; three elevations). |
| Motion | 150 to 250 ms ease-out; every animation disabled under `prefers-reduced-motion`. |
| Icons | Inline SVG sprite; each icon has a text label in simple mode. |

## 12.4 Component inventory (each with a story, a11y notes and tests)

Button (primary, secondary, danger, icon-only with label), TextField, NumberField (accepts Bangla and English digits), PhoneField (E.164 normalisation), Select and DistrictPicker (searchable, Bangla names), Stepper and WizardShell, StatusChip, ProvenanceChip ("calculated by rules"), SimulatedBadge, ExperienceNotEvidenceLabel, Card, ListItem, Tabs, BottomTabBar, SideNav, TopBar with language toggle and theme toggle, Toast and InlineAlert, Skeleton, EmptyState (with a next-step button), ConfirmDialog, Avatar, HandleBadge (role plus district), ImagePicker with client compression, Chart wrappers (lazy loaded), TrafficLight with text, Timeline and LotStepper, Banner for offline and demo.

## 12.5 Navigation structure

```mermaid
flowchart TD
    subgraph Mobile["Mobile: bottom tab bar, max 5 items"]
        M1["Home"] --- M2["Price"]
        M2 --- M3["My lots"]
        M3 --- M4["Community"]
        M4 --- M5["Me"]
    end
    subgraph Desktop["Desktop: side navigation"]
        D1["Home"] --- D2["Price"]
        D2 --- D3["Lots"]
        D3 --- D4["Community"]
        D4 --- D5["Process"]
        D5 --- D6["Profile"]
    end
    Mobile -. "moderator extras appear in Me and Home" .-> Role["Role aware home"]
    Desktop -. "queue, approvals, cases for staff roles" .-> Role
```

Role-based home shows **at most three** primary actions:

| Role | Home actions |
|---|---|
| Farmer | Today's price, Record a sale, My lots |
| Buyer | Pending confirmations, Declare stock, My lots |
| Consumer | Today's prices in my district, Community, Family savings calculator (simulation) |
| Moderator | Review queue, Buyer approvals, Held posts |
| Authority | Escalated cases, District map, Case summary |
| Admin | Roles, Thresholds and flags, System health |

## 12.6 UX states every screen must implement

Loading (skeleton, not spinner), empty (explains why and offers the next step), error (human Bangla text from `errors.*`, a retry button, and the request id in a collapsible "details"), offline (banner plus what still works), success (toast plus the next step).

## 12.7 Tests and checks

Component tests (Vitest and Testing Library); a11y checks with axe in Storybook or Playwright; visual regression screenshots at 375 px and 1280 px in both languages; token contrast script; bundle analyser report committed with the PR.

## 12.8 Definition of done (WP-D1)

Component library merged with stories; role-based homes and navigation implemented against real routes; contrast script green; bundle budget not exceeded (initial JS gzipped under 250 KB at this stage, tracked in CI).

---

# 13. WP-E Task sequence: wizards, next action, lot stepper, notifications

## 13.1 Goal

Every multi-step task is a guided wizard. The dashboard always tells the user the single most useful next action, computed from real state. Every hand-off between people produces a notification.

## 13.2 Wizard framework

Rules: "Step N of M", one decision per screen, visible Back button, never lose input, saved drafts, and the server **re-validates every step** (the client cannot skip steps by calling endpoints out of order).

```mermaid
stateDiagram-v2
    [*] --> step1 : open wizard
    step1 --> step2 : valid and Next
    step2 --> step1 : Back
    step2 --> step3 : valid and Next
    step3 --> step2 : Back
    step3 --> review : valid and Next
    review --> step3 : Back
    review --> submitting : Confirm
    submitting --> done : 201 or replayed 201
    submitting --> review : error, keep inputs
    done --> [*]
    step1 --> draft_saved : leave screen
    draft_saved --> step1 : return
```

**Drafts:** stored locally in IndexedDB, keyed by user pseudonym and wizard id, cleared on logout. Cross-device drafts are "planned", not built. Each submit carries an `Idempotency-Key` generated when the wizard opens, so retries are safe.

### Record a sale (4 steps)

| Step | Screen | Validation |
|---|---|---|
| 1 Product and place | Variety, district, market | Required; district from list |
| 2 Quantity and price | Quantity (kg or mon with conversion shown), offered price BDT per kg, shows the fair band and a traffic light | Positive numbers; warn (do not block) if below band, with the BDT per ton difference in plain Bangla |
| 3 Buyer | Choose the buyer by approved handle or invite by phone | Buyer must be approved; invitation by phone sends an outbox SMS if enabled |
| 4 Review | Everything in plain words, "Record 3 tons at 28 taka per kg to buyer X?" | Idempotent submit |

Unit rule: 1 mon = 37.3242 kg (store kilograms; show the conversion). Confirm this constant with the domain owner and record it in `DECISIONS.md`.

### Buyer: confirm a sale (3 steps) and Declare stock (3 steps)

Confirm: review lot, accept or reject (reject needs a reason code), done. Declare stock: reason from a list (festival buffer, cold storage booking, waiting for transport, weather delay, other with short text scanned by the lexicon), planned release date within a sensible window, review.

## 13.3 Lot state machine (maps to existing statuses; propose any missing status by Migration Proposal)

```mermaid
stateDiagram-v2
    [*] --> pending_confirmation : farmer records sale
    pending_confirmation --> confirmed : approved buyer confirms
    pending_confirmation --> rejected : buyer rejects with reason
    pending_confirmation --> expired : no response within TTL
    confirmed --> in_storage : buyer declares stock reason and release date
    confirmed --> released : buyer marks released without storage
    in_storage --> released : buyer marks released
    in_storage --> disputed : either party opens a dispute
    confirmed --> disputed : either party opens a dispute
    disputed --> confirmed : resolved by moderator
    disputed --> released : resolved by moderator
    released --> [*]
    rejected --> [*]
    expired --> [*]
```

Guards: confirmation only by the named buyer, who must be `approved`; declaration only by the buyer of record; every transition writes an audit entry and an outbox notification. `LOT_CONFIRM_TTL_HOURS` default 72; reminders at 6 h and 24 h to the buyer (and a "still waiting" notice to the farmer at 24 h).

## 13.4 Sequence: sale to release with notifications

```mermaid
sequenceDiagram
    participant F as Farmer
    participant A as API
    participant D as Database
    participant O as Outbox worker
    participant B as Buyer
    F->>A: POST /sales with Idempotency-Key
    A->>D: create lot pending, audit entry, outbox to buyer
    A-->>F: 201 lot pending, next action Waiting for buyer
    O-->>B: notification You have a sale to confirm
    B->>A: POST /lots/{id}/confirm
    A->>D: check buyer approved, status confirmed, audit entry, outbox to farmer
    O-->>F: notification Buyer confirmed
    B->>A: POST /lots/{id}/declare reason and release date
    A->>D: status in_storage, audit entry
    Note over A,D: Radar later reads lot age and share, never posts or likes
    B->>A: POST /lots/{id}/release
    A->>D: status released, audit entry, outbox to farmer
    O-->>F: notification Lot released
```

## 13.5 Next-action function (pure, deterministic, unit tested)

Signature: `next_action(user, state_snapshot, now) -> NextAction{key, params, route, urgency}`. No database calls inside; the caller supplies a snapshot. It returns **exactly one** action.

```mermaid
flowchart TD
    S(["Compute next action"]) --> R{"Role"}
    R -- "farmer" --> F1{"Any lot pending over 24 h?"}
    F1 -- "yes" --> FA1["Remind buyer or choose another buyer"]
    F1 -- "no" --> F2{"Any lot confirmed with a price below band?"}
    F2 -- "yes" --> FA2["Review price difference"]
    F2 -- "no" --> F3{"Price viewed today?"}
    F3 -- "no" --> FA3["See today's fair price"]
    F3 -- "yes" --> FA4["Record a sale"]
    R -- "buyer pending approval" --> BP["Waiting for approval and what to prepare"]
    R -- "buyer approved" --> B1{"Pending confirmations?"}
    B1 -- "yes" --> BA1["Confirm sale, oldest first"]
    B1 -- "no" --> B2{"Confirmed lot without declaration?"}
    B2 -- "yes" --> BA2["Declare stock by planned date"]
    B2 -- "no" --> B3{"Lot older than watch threshold?"}
    B3 -- "yes" --> BA3["Review lot age or file a note"]
    B3 -- "no" --> BA4["No action needed"]
    R -- "moderator" --> M1{"Queued signals?"}
    M1 -- "yes" --> MA1["Review N queued cases, highest priority first"]
    M1 -- "no" --> M2{"Pending approvals or held posts?"}
    M2 -- "yes" --> MA2["Review approvals or held posts"]
    M2 -- "no" --> MA3["Queue is clear"]
    R -- "authority or admin or consumer" --> X1["Role specific default"]
```

Golden cases (each is a test; add at least 25):

| # | Role | Snapshot | Expected key |
|---|---|---|---|
| 1 | farmer | no lots, price not viewed today | `view_price` |
| 2 | farmer | price viewed, no lots | `record_sale` |
| 3 | farmer | one lot pending for 30 h | `nudge_buyer` |
| 4 | buyer pending | any | `await_approval` |
| 5 | buyer approved | 2 pending confirmations | `confirm_sale` (oldest first) |
| 6 | buyer approved | confirmed lot, no declaration, 2 days left | `declare_stock` with date |
| 7 | moderator | 3 queued cases | `review_cases` with count 3 |
| 8 | moderator | no cases, 1 pending approval | `review_approvals` |
| 9 | consumer | any | `view_district_prices` |
| 10 | any role | session expired | `sign_in` |

## 13.6 Lot status stepper and notifications

The stepper shows: Recorded, Buyer confirmed, Stock declared, Released, with the actor **role** (never the name), the time, and a "hash verified" mark from the audit chain. Event catalogue:

| Event | Recipient | In-app | SMS (only if enabled) | i18n key |
|---|---|---|---|---|
| Sale recorded | Buyer | yes | yes | `notify.sale.pending` |
| Buyer confirmed | Farmer | yes | yes | `notify.lot.confirmed` |
| Buyer rejected | Farmer | yes | yes | `notify.lot.rejected` |
| Confirmation reminder 6 h and 24 h | Buyer | yes | 24 h only | `notify.lot.reminder` |
| Stock declared | Farmer | yes | no | `notify.lot.declared` |
| Lot released | Farmer | yes | no | `notify.lot.released` |
| Signal queued | Moderators | yes | no | `notify.signal.queued` |
| Buyer approval decision | Buyer | yes | yes | `notify.buyer.decision` |
| Post held or removed | Author | yes | no | `notify.post.state` |

Notification copy never contains accusatory wording (R3) and never includes another person's name.

## 13.7 Tests

Wizard cannot skip required steps (call step 4 endpoint without step 2 data returns 422); idempotent retry returns the same lot; next-action golden cases; lot state machine exhaustive transition table (every illegal transition rejected); reminder schedule with a fake clock; notifications created through the outbox in the same transaction (rollback leaves no notification); stepper shows roles not names.

## 13.8 Definition of done (WP-E)

G3: on staging, a farmer completes the Record a sale wizard on a 375 px viewport, a buyer confirms, the stepper updates for both, notifications arrive, retried submits create no duplicates, and all golden cases pass.

---

# 14. WP-B Blog and community

## 14.1 Goal

A safe place for farmers, buyers and consumers to share experience, without it ever becoming a place to publish accusations or personal data, and without it ever influencing the Radar (R7).

## 14.2 Scope

Posts (title, body, up to 4 photos, category, optional district, optional price chip), likes, one-level comments, share links with server-rendered Open Graph tags, reporting, moderator queue for held and reported items, takedown with reason and appeal, per-user rate limits. Every post and page shows **"Experience, not evidence"**.

Categories: `farming`, `storage`, `market_day`, `weather`, `questions`, `tips`.

## 14.3 Data model (Migration Proposal)

```mermaid
erDiagram
    USERS ||--o{ POSTS : writes
    POSTS ||--o{ POST_PHOTOS : has
    POSTS ||--o{ POST_LIKES : receives
    POSTS ||--o{ COMMENTS : has
    COMMENTS ||--o{ COMMENTS : replies
    POSTS ||--o{ REPORTS : targeted_by
    COMMENTS ||--o{ REPORTS : targeted_by
    POSTS ||--o{ CONTENT_HOLDS : held_by
    POSTS ||--o{ MODERATION_ACTIONS : actioned
    POSTS {
        uuid id PK
        uuid author_id FK
        string slug UK
        string title
        text body_md
        string category
        string district_id
        string state
        json price_chip
        datetime published_at
        datetime updated_at
    }
    POST_PHOTOS {
        uuid id PK
        uuid post_id FK
        string object_key
        string thumb_key
        int width
        int height
        int position
    }
    POST_LIKES {
        uuid post_id PK
        uuid user_id PK
        datetime created_at
    }
    COMMENTS {
        uuid id PK
        uuid post_id FK
        uuid parent_id FK
        uuid author_id FK
        text body
        string state
        datetime created_at
    }
    REPORTS {
        uuid id PK
        string target_type
        uuid target_id
        uuid reporter_id FK
        string reason_code
        text note
        string state
        datetime created_at
    }
    CONTENT_HOLDS {
        uuid id PK
        string target_type
        uuid target_id
        string trigger_code
        json matches
        string state
        datetime created_at
    }
    MODERATION_ACTIONS {
        uuid id PK
        string target_type
        uuid target_id
        uuid moderator_pseudonym
        string action
        string reason_code
        datetime created_at
    }
```

Rules: `UNIQUE(reporter_id, target_type, target_id)` on reports; `PRIMARY KEY(post_id, user_id)` on likes makes liking idempotent; **no foreign key and no import** from any Radar, signal or evidence module to these tables (R7).

## 14.4 API

| Method and path | Auth | Notes |
|---|---|---|
| `GET /posts` | public | Cursor pagination; only `published`; filters `category`, `district_id`; payload allowlist (handle, role label, district, counts; no user ids) |
| `GET /posts/{slug}` | public | Published only; photos as CDN URLs |
| `POST /posts` | active user | Idempotency key; runs the safety pipeline; returns `published` or `held` |
| `PATCH /posts/{id}` | author | Edit within state rules; re-runs the pipeline |
| `DELETE /posts/{id}` | author or moderator | Soft delete; photos removed from storage by the worker |
| `PUT /posts/{id}/like`, `DELETE /posts/{id}/like` | active user | Idempotent |
| `GET /posts/{id}/comments`, `POST /posts/{id}/comments` | read public, write active user | One reply level only; pipeline applies |
| `POST /reports` | active user | Target post or comment; reason code; one per user per target |
| `POST /posts/{id}/notify-moderator` | active user | Creates a **review request** (type `community_concern`) in the moderator queue, never a Radar signal or alert |
| `GET /moderation/community` | moderator | Held and reported items with matches highlighted |
| `POST /moderation/community/{id}/decision` | moderator | `approve`, `remove`, `request_edit`, with a reason code |
| `POST /posts/{id}/appeal` | author | One appeal per removal |
| `GET /share/blog/{slug}` | public | Server-rendered HTML with Open Graph tags (Section 14.8) |
| `POST /media/photos` | active user | Image pipeline (Section 14.5); returns a media id to attach to a post |

Rate limits: 5 posts per day, 30 comments per day, 60 likes per hour, 10 reports per day; new accounts: the **first 2 posts are always held for review** (`NEW_USER_POST_REVIEW`, default on) to blunt spam.

## 14.5 Photo pipeline

Client: compress before upload (longest side 1600 px, about 80% quality, convert HEIC to JPEG via canvas when the browser can); show size saved. Server: never trust the client.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant P as Image processor
    participant S as Object storage
    C->>C: resize and compress, max 4 photos
    C->>A: POST /media/photos multipart
    A->>A: size cap 5 MB, read first bytes for magic number
    alt not JPEG or PNG or WebP
        A-->>C: 415 UNSUPPORTED_IMAGE
    else allowed
        A->>P: decode with pixel limit to stop decompression bombs
        P->>P: drop all metadata, re-encode to WebP quality 80, max side 1600
        P->>P: make 400 px thumbnail
        P->>S: put with random UUID keys, content type image/webp
        S-->>A: stored
        A-->>C: 201 media id, dimensions
    end
    C->>A: POST /posts with media ids
    A->>A: safety pipeline, then publish or hold
```

Requirements: set Pillow `MAX_IMAGE_PIXELS` and reject larger images; **re-encode from decoded pixels** (copy no EXIF, XMP, ICC with location data); random keys, never user filenames; private bucket; **published** posts' images are served through the CDN, **held or removed** posts' images only through short-lived signed URLs to the author and moderators; no SVG or animated formats; ClamAV scanning is "planned" unless added. Tests use a fixture JPEG with GPS EXIF and assert the stored file has none; non-image bytes renamed `.jpg` are rejected; a 6 MB file is rejected; a 20000 by 20000 pixel image is rejected.

## 14.6 Safety pipeline (activity diagram)

```mermaid
flowchart TD
    S(["Post or comment submitted"]) --> N["Normalise: Unicode NFC, strip zero width characters, map Bangla digits to ASCII"]
    N --> L["Lexicon scan: accusatory words in English and Bangla"]
    N --> PH["Detect phone numbers, emails, URLs"]
    N --> NM["Heuristic name patterns: honorifics, business suffixes, handle impersonation"]
    L --> AG["Aggregate matches"]
    PH --> AG
    NM --> AG
    AG --> Q{"Any match?"}
    Q -- "no" --> U{"New user within first 2 posts?"}
    U -- "yes" --> H1["Hold for review"]
    U -- "no" --> PUB["Publish"]
    Q -- "yes" --> H2["Hold, store matches, tell author in plain Bangla what to remove"]
    H1 --> MQ["Moderator queue"]
    H2 --> MQ
    PUB --> DONE(["Visible, report button available"])
    MQ --> DEC{"Moderator decision"}
    DEC -- "approve" --> PUB
    DEC -- "request edit" --> AE["Author edits and resubmits"]
    AE --> S
    DEC -- "remove" --> RM["Takedown with reason and appeal path"]
```

Matches **hold for review; they never auto-publish and never auto-punish**. The scanner is heuristic: measure it on a 100-item labelled set you create (50 benign, 50 problematic, in Bangla and English) and report precision and recall in the PR; do not claim more than you measured. Held-post author message (Bangla, plain): explains that the post was paused because it may contain a name, a phone number or an accusation, shows the highlighted parts, and offers "Edit and send again".

## 14.7 State machines

Post:

```mermaid
stateDiagram-v2
    [*] --> draft : author starts
    draft --> submitted : author submits
    submitted --> published : pipeline clean
    submitted --> held : pipeline match or new user rule
    held --> published : moderator approves
    held --> edit_requested : moderator asks for edit
    edit_requested --> submitted : author resubmits
    held --> removed : moderator removes
    published --> reported : user report or three distinct reporters
    reported --> published : moderator keeps
    reported --> removed : moderator removes
    published --> removed : author deletes
    removed --> appealed : author appeals once
    appealed --> published : moderator restores
    appealed --> removed : moderator upholds
    removed --> [*]
```

Auto-hide rule: three **distinct** reporters move a post to `reported` (hidden pending review), never to `removed`. This reduces brigading risk, and the same moderator decision is required either way.

Sequence: report, takedown and appeal:

```mermaid
sequenceDiagram
    participant R as Reporter
    participant A as API
    participant Q as Moderator queue
    participant M as Moderator
    participant U as Author
    R->>A: POST /reports with reason
    A->>Q: add item, notify moderators via outbox
    M->>Q: open item, see content and matches
    M->>A: decision remove with reason code
    A->>A: write moderation action and audit entry, no content in the chain
    A->>U: notification with reason in plain Bangla and appeal link
    U->>A: POST /posts/{id}/appeal with explanation
    A->>Q: appeal item for a different moderator when possible
    M->>A: restore or uphold
    A->>U: final notification
```

Transparency: a public aggregate page shows counts of posts removed by reason code per month (no content, no names).

## 14.8 Share links and Open Graph

The SPA cannot serve per-post Open Graph tags to crawlers, so sharing uses a tiny server-rendered endpoint.

```mermaid
sequenceDiagram
    participant U as User
    participant W as Web app
    participant WA as WhatsApp or Facebook crawler
    participant A as API share endpoint
    U->>W: tap Share on a post
    W-->>U: copy link and WhatsApp and Facebook buttons using the share URL
    U->>WA: sends the share URL in a chat
    WA->>A: GET /share/blog/{slug}
    A->>A: published post only, escape all values, build absolute image URL
    A-->>WA: HTML with og:title, og:description 160 chars, og:image thumbnail, og:url, og:locale bn_BD
    Note over A: Human visitors get a meta refresh and script redirect to the SPA post route
```

Rules: published posts only (anything else returns a generic 404 page with generic OG tags); description is plain text, truncated, HTML-escaped, with no author real name; image is the CDN thumbnail; canonical URL points to the SPA route; cache for 5 minutes; WhatsApp link `https://wa.me/?text=<urlencoded text and share URL>`, Facebook link `https://www.facebook.com/sharer/sharer.php?u=<urlencoded share URL>`; copy-link uses the Clipboard API with a fallback.

## 14.9 Price chip (never user typed)

The author picks "attach today's price for my district". The client sends `{district_id, date}`; the **server** calls the fair-price service and stores the computed band and timestamp in `price_chip`, rendered with the "calculated by rules" chip and the date. Posts containing a user-typed text such as "fair price is 45" are not blocked, but the UI labels all user text as opinion, and only the chip carries the calculated band.

## 14.10 Markdown subset and rendering

Allowed: paragraphs, bold, italic, bullet and numbered lists, line breaks. **No raw HTML, no images via Markdown, no links** in v1 (URLs are held by the scanner). Render server-side to sanitised HTML using an allowlist sanitiser (for example `markdown-it` with HTML disabled followed by an allowlist clean step), or render client-side to React nodes without `dangerouslySetInnerHTML`. Add an XSS test corpus (OWASP cheat-sheet strings, Bangla combining characters, zero-width tricks).

## 14.11 Tests (minimum)

1. Accusatory word in English and Bangla holds the post; the allowlist file permits the same words only in the official policy page.
2. Phone numbers in ASCII and Bangla digits, emails and URLs are held.
3. EXIF/GPS removed; non-image and oversized files rejected; decompression bomb rejected.
4. Like idempotency (repeat PUT returns the same state; DELETE twice is safe); comment depth capped at one level.
5. Rate limits for posts, comments, likes, reports; first-two-posts hold for new users.
6. Public payload allowlist: no user ids, real names, phone numbers or emails; a seeded "real name" never appears in any public response.
7. Report uniqueness; three distinct reporters hide the post; moderator decision restores or removes; appeal flow; every action audited without content.
8. R7 architecture test: no import path or foreign key from Radar or evidence modules to community tables; creating a hundred posts changes no signal count.
9. Share endpoint escapes HTML, returns 404 for held or removed posts, and produces valid OG tags.
10. XSS corpus renders inert.

## 14.12 Definition of done (WP-B)

G4: on staging, a farmer posts with a photo from a phone, the post is held then approved, another user likes, comments and shares the link to WhatsApp with a correct preview; a report leads to a takedown with a reason and an appeal; scanner precision and recall are reported; all tests green.

---

# 15. WP-C Voice for low-literacy users

## 15.1 Goal

A farmer who finds typing hard can hear prompts and speak simple commands. Voice is an **input convenience**, never a decision-maker: the command set is closed, numbers are parsed by deterministic code, and nothing is written without a spoken or tapped yes.

## 15.2 Honest limits (put these in the UI help page and the PR)

- Browser speech recognition support and Bangla (`bn-BD`) quality vary by browser and device. Some browsers send audio to the vendor's cloud for recognition. **Show a consent message before first use** and offer typed input instead.
- Text-to-speech voices for Bangla are not available on every phone. Fall back to recorded prompts for the core screens, and to text.
- Voice accuracy is only what the evaluation (Section 15.8) measured. Do not claim more.
- Noise, dialects and accents reduce accuracy; every voice action must be completable by tap.

## 15.3 Architecture

```mermaid
flowchart LR
    Mic["Microphone"] --> STT["Speech to text adapter"]
    STT --> T["Transcript text"]
    T --> NRM["Normalise Bangla text"]
    NRM --> INT["Deterministic intent rules"]
    NRM --> NUM["Deterministic number parser"]
    INT --> CMD["Closed command router"]
    NUM --> CMD
    CMD --> CONF["Confirmation read back and spoken or tapped yes"]
    CONF --> API["Normal API call with Idempotency-Key and X-Input-Mode voice"]
    CMD --> TTS["Text to speech or recorded prompts"]
    STT -. "Phase 1: browser SpeechRecognition" .-> B1["Browser engine"]
    STT -. "Phase 2 behind flag: server STT after consent, audio never stored" .-> B2["Server STT"]
```

Adapters: `SttAdapter` interface with `BrowserSttAdapter` (Phase 1), `ServerSttAdapter` (Phase 2, flag `VOICE_SERVER_STT`), and `TypedFallbackAdapter`. Feature detection chooses the best available; the UI always shows the transcript so the user can correct it.

## 15.4 Closed command set

| Command | Example phrases (Bangla) | Action | Writes data? |
|---|---|---|---|
| Today's price | "আজকের দাম", "দাম কত" | Navigate to Price and read the band and date aloud | No |
| Record a sale | "বিক্রি লিখো", "বিক্রি করব" | Open the Record a sale wizard with parsed values prefilled | **Only after confirmation** |
| My lots | "আমার লট", "আমার বিক্রি" | Open My lots and read the count and statuses | No |
| Read this page | "পড়ে শোনাও" | Read visible page text through TTS | No |
| Help | "সাহায্য" | Read the list of commands | No |

Anything else: "I did not understand, please tap a button" plus highlighted big buttons. **Voice cannot** confirm lots, approve buyers, moderate, delete accounts, or change settings. Defence in depth: requests sent in voice mode carry `X-Input-Mode: voice`, and the server rejects that header on any endpoint outside an allowlist (`POST /sales`, `GET` reads) with 403 `VOICE_NOT_ALLOWED`.

## 15.5 Intent resolution (activity diagram)

```mermaid
flowchart TD
    S(["Transcript received"]) --> N["Normalise: Unicode NFC, trim, strip filler words, map Bangla digits"]
    N --> K{"Matches a command pattern?"}
    K -- "no" --> F["Say not understood, show buttons"]
    K -- "yes" --> C{"Command"}
    C -- "price, lots, read, help" --> R["Execute read only action"]
    C -- "record sale" --> E["Extract quantity, unit, price with the number parser"]
    E --> V{"All required values found and in sane range?"}
    V -- "no" --> Q["Ask one missing value at a time"]
    Q --> S
    V -- "yes" --> RB["Read back: Record 3 tons at 28 taka per kg?"]
    RB --> Y{"Spoken or tapped answer"}
    Y -- "yes" --> POST["Submit with Idempotency-Key"]
    Y -- "no" --> CAN["Cancel, nothing saved"]
    Y -- "unclear or 15 s silence" --> CAN
    POST --> OK(["Confirmation screen with stepper"])
```

Sane ranges (configurable): quantity 1 kg to 100 tons, price 1 to 500 BDT/kg; outside these ask again, never assume.

## 15.6 Sequence: record a sale by voice with mandatory confirmation

```mermaid
sequenceDiagram
    participant F as Farmer
    participant V as Voice module
    participant W as Wizard UI
    participant A as API
    F->>V: speaks Record a sale, three tons, twenty eight taka
    V->>V: transcript, rules find command, parser finds 3 ton and 28 taka
    V->>W: open wizard with prefilled values
    V-->>F: reads back Record 3 tons at 28 taka per kg?
    alt farmer says yes or taps Yes
        W->>A: POST /sales with Idempotency-Key and X-Input-Mode voice
        A->>A: validate, band check, audit entry
        A-->>W: 201 lot pending
        W-->>F: spoken and written confirmation
    else farmer says no, silence, or unclear
        W-->>F: cancelled, nothing was saved
    end
```

## 15.7 Number parser specification

Pure function `parse_quantity_price(text, lang) -> ParsedValues | error`. Deterministic, no network, no model. Implement in TypeScript (client) and mirror in Python for tests, sharing one JSON fixture file `tests/fixtures/bn_numbers.json` consumed by both test suites so the two never drift.

Must handle: Bangla digits (০ to ৯), English digits, mixed forms; Bangla number words (এক to নিরানব্বই, including the irregular tens and units); place words `শ` (শো, শত), `হাজার`, `লাখ`, `কোটি`; fractions `দেড়` (1.5), `আড়াই` (2.5), `সাড়ে N` (N plus 0.5), `সওয়া N` (N plus 0.25), `পৌনে N` (N minus 0.25); decimals ("তিন দশমিক পাঁচ"); units `কেজি`, `টন`, `মণ` (converted to kg), and currency `টাকা`; patterns such as "প্রতি কেজি ২৮ টাকা". Ambiguity rule: if a value cannot be parsed with certainty, return an error and ask again. Golden cases are listed in Appendix D; add at least 60.

## 15.8 Evaluation protocol (required deliverable, gate G5)

1. Collect **50 test utterances** across the five commands and quantity/price phrases, from **at least five speakers** with different ages, genders and regional accents, in quiet and noisy conditions (record on the target low-end phones).
2. Run through the actual adapter in use. Store **transcripts and recognition outputs only** in `docs/voice/EVAL.md` (no audio in the repository; get consent from speakers).
3. Report: command accuracy, number exact-match rate (quantity and price separately), word error rate if you compute it, and the failure examples. State the device, browser, noise level and speakers.
4. Decision rule: if the number exact-match rate in normal conditions is below the threshold set in `DECISIONS.md`, voice ships as an **opt-in beta** with the mandatory confirmation (already required), and the PR says so. Never round up.

## 15.9 "Simple mode" for farmers

A setting (offered at first login for farmers) that shows large icon buttons with Bangla labels for the five commands, reads screens aloud on request, uses one decision per screen, and shows a persistent "Tap to talk" button when voice is supported. All of it works without voice. No audio is stored; the UI says so.

## 15.10 Tests

Number parser golden cases (client and server fixtures shared); confirmation required before any write (a spoken command alone never calls `POST /sales`); the command router cannot reach non-whitelisted routes; the server rejects `X-Input-Mode: voice` on non-allowlisted endpoints; unsupported browser falls back cleanly; no audio blob is persisted (a test inspects storage and network calls); the evaluation report exists and states measured numbers.

## 15.11 Definition of done (WP-C)

G5: the evaluation report is committed with measured numbers; the confirmation gate and whitelist tests pass; on a real phone (device listed in the PR), a user records a sale by voice or falls back to tap; the PR states the limits from Section 15.2.

---

# 16. WP-D2 PWA, performance, accessibility and the Process page

## 16.1 Goal

The app installs on a phone, opens fast on a weak network, tells the truth when offline, and meets the performance and accessibility budgets with measured evidence.

## 16.2 PWA design

- **Manifest:** Bangla `name` and `short_name` from brand config, `display: standalone`, `lang: bn`, theme colour, maskable icons (192 and 512), a start URL that routes by role.
- **Service worker (Workbox via `vite-plugin-pwa`):**

| Resource | Strategy | Notes |
|---|---|---|
| App shell (HTML, hashed JS and CSS, fonts) | Precache | `index.html` revalidated on every load |
| Public aggregates and today's price | Stale-while-revalidate | Stored with a timestamp; UI shows "last updated at" |
| Published post images and thumbnails | Cache-first with expiry (60 entries, 7 days) | Public only |
| Authenticated API responses (lots, profile, queue) | **Network only, never cached** | Shared-phone privacy |
| Any write | Network only, queued if offline (Section 16.3) | Idempotency keys |

- **Offline shell:** opens to the last-seen price and a clear banner "You are offline. You can still read the last price. Sales will be sent when you are back online." Do not show cached personal data.
- **Update flow:** when a new service worker is waiting, show a toast "New version available. Refresh". Never reload mid-wizard.
- **Install prompt:** show a gentle in-app install hint after the second visit; respect dismissal.

## 16.3 Offline write queue

Only **record a sale** and **comment/like** may queue offline in v1; confirmations and moderation actions require a live connection because they need fresh state.

```mermaid
sequenceDiagram
    participant U as User
    participant W as Web app
    participant Q as IndexedDB queue
    participant A as API
    U->>W: submit sale while offline
    W->>Q: store request with Idempotency-Key, status queued
    W-->>U: Saved on this phone, will send when online
    Note over W: Connection returns, or user opens the app again
    W->>Q: read queued items oldest first
    loop each queued item
        W->>A: POST with the stored Idempotency-Key
        alt 2xx or replayed 2xx
            A-->>W: ok
            W->>Q: remove item, update UI and stepper
        else 4xx validation
            A-->>W: error
            W->>Q: mark failed and ask the user to fix
        else network or 5xx
            W->>Q: keep and retry with backoff
        end
    end
    Note over W: iOS may not support background sync, so flush on app open and on online event
```

Queue is keyed by user pseudonym and cleared on logout (warn if unsent items exist). Items older than 7 days are dropped with a notice.

## 16.4 Performance budget and techniques

| Metric | Budget |
|---|---|
| Initial JavaScript (gzipped), main routes | **under 250 KB** |
| Total initial transfer on first visit | under 500 KB |
| LCP on mid-range phone, throttled 4G | under 2.5 s |
| CLS | under 0.1 |
| INP | under 200 ms |
| Lighthouse mobile (performance and accessibility) | **90 or more** on Home, Price, My lots, Community, Sign in |

Techniques: route-level code splitting; lazy-load Recharts and any chart route; avoid heavy dependencies (audit with `vite-bundle-visualizer`, commit the report); self-hosted font subset with preload; compress with Brotli at Caddy; immutable caching for hashed assets; responsive `srcset` for post images; client-side image compression before upload; skeletons instead of layout shift; avoid large icon libraries (use an SVG sprite). CI runs **Lighthouse CI** with assertions and a bundle-size check script that fails the build above budget.

## 16.5 Accessibility (WCAG 2.2 AA)

Keyboard operability everywhere, visible focus, logical heading order, labelled form fields, error text linked with `aria-describedby`, live regions for toasts, colour never the only signal (traffic lights always carry text), 48 px targets, reduced motion, dark mode contrast, zoom to 200% without loss, screen-reader pass on the three most important flows (sign in, record a sale, read the price) using TalkBack on Android and NVDA on desktop; record the results in `docs/qa/A11Y.md`. Axe has zero serious or critical issues on all routes in both languages.

## 16.6 Process page (public)

A public page `/process` with the swimlane of the whole flow, reachable from the nav, with an accessible text alternative (an ordered list for screen readers and for people who cannot render the diagram). Render as inline SVG generated from the diagram below, or as a hand-built accessible SVG; labels come from i18n.

```mermaid
flowchart TB
    subgraph Farmer["Farmer lane"]
        f1["See fair price with calculation"] --> f2["Record sale"]
        f2 --> f3["Track lot stepper"]
    end
    subgraph Buyer["Buyer lane"]
        b0["Register and get approved"] --> b1["Confirm or reject sale"]
        b1 --> b2["Declare stock reason and release date"]
        b2 --> b3["Release lot"]
    end
    subgraph System["System lane"]
        s1["Write hash chained audit entry"]
        s2["Radar checks lot age, share and price gap"]
        s3["Raise signal: unusual pattern, please review"]
    end
    subgraph Moderator["Moderator lane"]
        m1["Review evidence and innocent explanations"]
        m2["Dismiss, request info, or escalate"]
    end
    subgraph Authority["Authority lane"]
        a1["See escalated cases only"]
    end
    subgraph Public["Public and community lane"]
        p1["Aggregate price dashboard"]
        p2["Experience posts, not evidence"]
    end
    f2 --> b1
    b1 --> s1
    b2 --> s1
    s1 --> s2
    s2 --> s3
    s3 --> m1
    m1 --> m2
    m2 --> a1
    s2 --> p1
    f3 --> p2
```

The page must also state the honest claim: "visibility, evidence, deterrence, faster human action; the system does not stop hoarding by itself."

## 16.7 Tests and evidence

Lighthouse CI reports for the five main routes (mobile and desktop) committed in `docs/qa/lighthouse/`; bundle report; offline Playwright test (go offline, open app, see last price and banner, queue a sale, go online, verify exactly one lot); service worker update test; axe scan; screen-reader notes.

## 16.8 Definition of done (WP-D2)

G6: budgets met with committed evidence; installable on a real Android phone (device listed); offline queue test green; accessibility audit committed; Process page live in both languages.

---

# 17. WP-F2 Production hardening and launch readiness

## 17.1 Goal

Everything needed to run Matir Hat for real users safely, and the evidence to prove each claim.

## 17.2 Security hardening checklist

| Area | Requirement |
|---|---|
| Transport | HTTPS everywhere via Caddy automatic certificates; HSTS (start with 1 month, then 1 year after verifying), redirect HTTP to HTTPS |
| Headers | `Content-Security-Policy` (see below), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self), camera=(self), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY` (or `frame-ancestors 'none'`) |
| CORS | Allowlist of exact origins from env; no wildcard; credentials only where required |
| Auth | Section 11.5; **staff 2FA (TOTP) required for moderator, authority, admin** (Migration Proposal for secret storage and recovery codes; secrets encrypted, recovery codes hashed) |
| Rate limiting | Redis-backed tiers from Section 11.7 for all route groups; per-IP and per-user; trusted proxy configuration so client IPs are real |
| Input | Pydantic strict models, size limits on bodies (1 MB JSON, 5 MB per image), content-type checks |
| Uploads | Section 14.5 plus total storage quota per user |
| Dependencies | `pip-audit` and `npm audit` in CI (fail on high), Dependabot or Renovate weekly, lockfiles committed |
| Containers | Non-root, read-only root filesystem where possible, dropped capabilities, Trivy scan in CI (fail on critical), minimal base images, no shell tools in runtime images |
| Secrets | Env or Docker secrets only; rotation procedure documented; `gitleaks` in CI and as a pre-commit hook; secrets never in logs |
| Admin | Admin routes on the same origin but behind role plus 2FA plus IP allowlist option; admin actions audited |
| Errors | No stack traces or SQL in responses; problem+json with request id |
| Debug | `DEBUG=false` enforced by the boot validator |
| Database | Least-privilege roles (Section 10.3); TLS to the DB; connection limits; statement timeout 5 s for API role |
| Logging | Scrubbed logs; retention 30 days; access restricted |

Example CSP (adapt hostnames; no inline scripts or styles; the share endpoint uses `meta refresh`, no script):

```
default-src 'self';
script-src 'self';
style-src 'self';
img-src 'self' https://cdn.example.com data: blob:;
font-src 'self';
connect-src 'self' https://api.example.com;
media-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests
```

Run an **OWASP ASVS Level 1** self-assessment and commit `docs/security/ASVS-L1.md` with pass, fail or not-applicable for each item and links to tests; fix or document each fail. Add a short abuse-case test suite (Appendix B) to CI.

## 17.3 Reliability

| Topic | Requirement |
|---|---|
| Health | `/health` (liveness) and `/ready` (DB, Redis, storage, migrations at head) |
| Graceful shutdown | Handle SIGTERM: stop accepting, finish in-flight requests (30 s), flush outbox claim, close pools |
| Backups | **Nightly encrypted** database backups (for example `pg_dump` or physical backup, encrypted with `age`), uploaded to a separate bucket and account, retention 14 daily plus 8 weekly; object storage versioning on the media bucket; backup success alert |
| Restore drill | **Run once for real** before launch and again quarterly (Section 17.4); log results in `docs/runbooks/restore-drill-YYYYMMDD.md` |
| Observability | Structured logs with request ids; metrics; error tracking; uptime check (external) on `/ready` and the home page; alerts (17.5) |
| Migrations | Run as a one-off job in the pipeline; expand/contract; every release PR lists migrations and compatibility |
| Rollback | Redeploy the previous image sha; forward-fix migrations; rollback rehearsed on staging |
| Capacity | k6 baseline (Appendix E), reported as measured numbers on the test environment |
| Time sync | NTP on hosts; token expiry tolerant of 60 s skew |

## 17.4 Backup and restore drill (sequence diagram)

```mermaid
sequenceDiagram
    participant Cron as Scheduler
    participant DB as Production database
    participant Job as Backup job
    participant B as Backup bucket
    participant Op as Operator
    participant T as Throwaway restore host
    Cron->>Job: nightly at 02:00 Asia/Dhaka
    Job->>DB: consistent dump using mh_backup role
    Job->>Job: encrypt with age public key, compute checksum
    Job->>B: upload dated object and checksum
    Job-->>Cron: success metric, alert on failure
    Note over Op,T: Restore drill, at least before launch and quarterly
    Op->>B: fetch latest backup and checksum
    Op->>T: decrypt with offline private key
    Op->>T: restore into a fresh PostgreSQL
    Op->>T: run migrations check, verify_chain, row counts, sample queries
    Op->>Op: record elapsed time as measured RTO and backup age as measured RPO
    Op->>T: destroy throwaway host
    Op->>Op: write restore-drill log with any problems and fixes
```

Document the **measured** recovery time and recovery point; do not state targets as facts until measured. The private decryption key is stored offline with two named custodians.

## 17.5 Alerts and service level objectives

SLOs (targets to be validated, not promises): public price endpoint p95 latency under 300 ms at baseline load; API availability 99.5% monthly; outbox oldest pending message under 5 minutes; backup age under 26 hours.

| Alert | Condition | Severity |
|---|---|---|
| API down | `/ready` failing 2 minutes | Page |
| Error rate | 5xx above 2% for 5 minutes | Page |
| Latency | p95 above 1 s for 10 minutes | Warn |
| Outbox lag | oldest pending above 15 minutes or any dead rows | Warn |
| SMS spend | above 80% of daily budget | Warn |
| Login failures | spike above baseline times 5 | Warn (possible attack) |
| Disk or DB connections | above 80% | Warn |
| Backup | no success in 26 hours | Page |
| Certificate expiry | under 14 days | Warn |
| Held-post queue age | oldest above 24 hours | Warn |

## 17.6 Incident response (activity diagram)

```mermaid
flowchart TD
    D(["Alert or report received"]) --> T["Triage: severity and scope"]
    T --> S{"Security or privacy impact?"}
    S -- "yes" --> C1["Contain: revoke sessions and keys, block abuse, take affected feature offline with a flag"]
    S -- "no" --> C2["Mitigate: rollback or scale or fix forward"]
    C1 --> I["Investigate using request ids and audit log"]
    C2 --> I
    I --> N{"Personal data affected?"}
    N -- "yes" --> L["Notify legal contact and follow the legal process in the privacy draft"]
    N -- "no" --> R["Restore service and verify with smoke tests"]
    L --> R
    R --> P["Post incident review within 5 working days"]
    P --> A["Action items with owners and dates"]
    A --> E(["Close"])
```

## 17.7 Data retention and deletion jobs

| Data | Retention |
|---|---|
| OTP challenges | Delete 1 day after expiry |
| Refresh tokens | Delete 60 days after expiry or revocation |
| Idempotency keys | 24 hours |
| Outbox rows (sent) | 30 days; dead rows kept until resolved |
| Security and access logs | 30 days |
| Notifications | 90 days |
| Deletion requests | Keep the row 1 year with no personal data |
| Posts, comments, photos | Until the author deletes or account deletion runs |
| Lots and audit log | Retained for record integrity (pseudonymous after account deletion) |
| Rate-limit counters | TTL in Redis |

Each job is idempotent, scheduled by the worker, logged, and tested with a fake clock.

## 17.8 Legal and safety pages (drafts, clearly marked)

Create `privacy`, `terms`, `content-policy` and `takedown-and-appeal` pages in Bangla and English. Header on each: **"Draft for legal review. Not legal advice."** Content must reflect what the system actually does (Section 8.7 data map, retention table, deletion behaviour, voice consent, moderation reasons). **Do not invent legal claims, laws or compliance statuses.** List open questions for counsel in `docs/legal/OPEN_QUESTIONS.md` (for example: lawful basis for retaining pseudonymous audit records after deletion; data localisation expectations; liability for user posts; requirements for SMS sender registration; how to handle government requests).

## 17.9 Launch checklist (go/no-go)

| # | Item | Evidence | Pass |
|---|---|---|---|
| 1 | All gates G0 to G6 passed | Links to PRs and reports | [ ] |
| 2 | Restore drill executed, measured RTO and RPO recorded | Drill log | [ ] |
| 3 | k6 baseline report on staging | Report file | [ ] |
| 4 | ASVS L1 self-assessment, no unresolved high findings | ASVS file | [ ] |
| 5 | Production boot refuses simulated rows (tested) | Test log | [ ] |
| 6 | Staff 2FA enforced | Test log | [ ] |
| 7 | Backups running and alerting | Dashboard screenshot | [ ] |
| 8 | Rollback rehearsed on staging | Log | [ ] |
| 9 | Legal drafts reviewed by counsel (or explicitly launched as draft in a closed pilot) | Review note | [ ] |
| 10 | Moderator and admin onboarding guide and a trained moderator on call | Guide and roster | [ ] |
| 11 | Real SMS provider tested end to end with a Bangladeshi number | Screenshot or log | [ ] |
| 12 | Honest-claims review of all copy (Section 1.3) | Reviewer sign-off | [ ] |
| 13 | Support contact and incident contact published | Page link | [ ] |

**Closed pilot recommended:** launch to a limited set of districts and users first, with the demo environment unchanged and separate. First 14 days: daily review of error rate, queue ages, SMS spend, and moderation volume; no new features, fixes only.

## 17.10 Definition of done (WP-F2)

G7: every checklist item has evidence; the document `docs/PRODUCTION_READINESS.md` summarises results with measured numbers and states plainly what is **not** yet validated (Radar calibration, real-world impact, legal review status). Only then may the team write "production ready" for the specific deployment and date.

---

# 18. Appendices

## Appendix A: Environment variable matrix

`R` required, `O` optional, `-` not used. Never commit real values; `.env.example` contains placeholders and comments.

| Variable | dev | staging | prod | demo | Notes |
|---|---|---|---|---|---|
| `ENV` | R | R | R | R | `dev`, `staging`, `production`, `demo` |
| `DEBUG` | O | false | **false enforced** | false | Boot validator refuses `true` in production |
| `DEMO_MODE` | O | false | **false enforced** | true | Env only, never a DB flag |
| `PUBLIC_BASE_URL` | R | R | R | R | Used for share links and OG tags |
| `CORS_ORIGINS` | R | R | R | R | Comma list of exact origins; no `*` |
| `SECRET_KEY` | R | R | R | R | At least 32 random bytes; validated for length |
| `JWT_ISSUER`, `JWT_AUDIENCE` | R | R | R | R | |
| `ACCESS_TOKEN_TTL_MIN` | O (15) | O | O | O | |
| `REFRESH_TOKEN_TTL_DAYS` | O (30) | O | O | O | |
| `PEPPER_KEY` | R | R | R | R | HMAC key for identity hashes and OTP codes |
| `FIELD_ENCRYPTION_KEY` | R | R | R | R | Encrypts stored phone and email values |
| `DATABASE_URL` | R | R | R | R | App role `mh_app` |
| `DATABASE_URL_MIGRATE` | O | R | R | R | Owner role, pipeline only |
| `MCP_DATABASE_URL` | O | R | R | R | Read-only role `mh_mcp_ro` |
| `DB_POOL_SIZE`, `DB_STATEMENT_TIMEOUT_MS` | O | O | O | O | |
| `REDIS_URL` | O (dev fake) | R | R | R | Rate limits and locks |
| `S3_ENDPOINT`, `S3_REGION` | MinIO | R | R | R | |
| `S3_BUCKET_PRIVATE`, `S3_BUCKET_PUBLIC` | R | R | R | R | |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | R | R | R | R | Scoped credentials per bucket |
| `CDN_BASE_URL` | - | O | R | O | Public media |
| `SMS_PROVIDER` | `mock` | `sandbox` | real | `mock` | Adapter name |
| `SMS_API_KEY`, `SMS_SENDER_ID` | - | O | R | - | |
| `SMS_DAILY_BUDGET` | - | R | R | - | Count cap with alert at 80% |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | `mock` | O | R | `mock` | |
| `SENTRY_DSN` | - | O | R | - | Disabled when empty |
| `METRICS_TOKEN` | - | R | R | - | Protects `/metrics` |
| `BRAND_NAME_BN`, `BRAND_NAME_EN`, `SUPPORT_EMAIL` | R | R | R | R | |
| `LOT_CONFIRM_TTL_HOURS` | O (72) | O | O | O | |
| `NEW_USER_POST_REVIEW` | O (true) | O | O | O | First 2 posts held |
| `FEATURE_SMS`, `FEATURE_COMMUNITY`, `FEATURE_VOICE_SERVER_STT` | O | O | O | O | Defaults documented in `docs/flags.md` |
| `STAFF_2FA_REQUIRED` | O | true | **true** | O | |
| `BACKUP_AGE_RECIPIENT`, `BACKUP_BUCKET` | - | R | R | - | Public key only on the server |
| `TRUSTED_PROXY_CIDRS` | O | R | R | R | For correct client IPs |

## Appendix B: Threat model and abuse-case tests

STRIDE-style summary. Each row needs at least one automated test (referenced in `docs/security/THREAT_MODEL.md`).

| Asset | Threat | Mitigation | Test |
|---|---|---|---|
| Lot integrity | Fake buyer fabricates a confirmed lot | Buyer approval gate; confirm only by approved named buyer; audit entries | Unapproved buyer confirm returns 403 |
| Lot integrity | Farmer and buyer collude on false data | Out of scope for v1; documented; Radar and moderator review remain; planned: cross-checks | Documented limitation |
| Audit chain | Row edited or deleted | DB permissions plus triggers; Verify chain | Tamper test detects |
| Accounts | Role self-escalation | Server ignores role fields except allowlist at register; policy module | Escalation matrix tests |
| Accounts | Credential stuffing, OTP brute force | Rate limits, lockout, OTP attempt cap, uniform responses | Rate limit and lockout tests |
| Accounts | SMS pumping fraud | Per-identity and per-IP caps, daily budget alert | Cap tests, budget alert test |
| Sessions | Refresh token theft | Rotation and reuse detection, HttpOnly cookie, short access token | Reuse revokes family |
| Community | Doxxing or accusation of a named person | Scanner, hold queue, takedown, appeal | Scanner and flow tests |
| Community | Stored XSS | No raw HTML, sanitiser, CSP | XSS corpus test |
| Community | Image-borne location leak | Re-encode from pixels, strip metadata | EXIF test |
| Community | Upload abuse (bombs, huge files) | Size and pixel limits, type by magic bytes | Rejection tests |
| Radar | Posts manipulate signals | R7 architecture test, no shared tables | Import and FK tests |
| Voice | Misrecognised command writes data | Closed set, deterministic parser, mandatory confirmation, server allowlist | Confirmation and allowlist tests |
| Voice | Audio privacy | Consent text, no storage, typed alternative | No-persist test |
| Public pages | Reidentification through small aggregates | Minimum sample thresholds, allowlisted payloads | Threshold and payload tests |
| MCP | Write access via AI tools | Read-only DB role and tool annotations | Insert attempt fails |
| Infrastructure | Secret leak | gitleaks, env-only secrets, scrubbed logs | CI scan, log scrub test |
| Infrastructure | Supply chain compromise | Lockfiles, audits, image scans, pinned base images | CI audits |
| Availability | Abuse or load spike | Rate limits, caching, k6 baseline, alerts | Load report |
| Data loss | Disk or operator error | Encrypted backups, restore drill | Drill log |

## Appendix C: Content scanner (lexicon) specification

**Purpose:** enforce R3 across API output, i18n files, templates, and user content. For user content a hit means **hold for review**, never auto-publish.

Files: `backend/app/safety/lexicon/en.yml`, `backend/app/safety/lexicon/bn.yml`, `backend/app/safety/allowlist.yml` (paths and string ids permitted to contain lexicon words, such as the content policy page that explains what is not allowed). Changes by PR with tests; owners: content lead and a moderator.

Categories and seed terms (extend with the content team; keep this list in the repo, not hardcoded):

| Category | English seed | Bangla seed |
|---|---|---|
| accusation | guilty, hoarder, criminal, thief, cheat, fraud, scam, corrupt, black marketeer, syndicate | দোষী, মজুতদার, অপরাধী, চোর, প্রতারক, জালিয়াত, কালোবাজারি, সিন্ডিকেট, দুর্নীতিবাজ |
| personal data | phone numbers, emails, URLs | ফোন নম্বর (বাংলা অঙ্কসহ), ইমেইল, লিংক |
| naming heuristics | Mr, Mrs, Haji, Md, "& Sons", "Traders", "Enterprise" followed by a capitalised name | জনাব, মোঃ, হাজী, ট্রেডার্স, এন্টারপ্রাইজ, ভাণ্ডার, স্টোর এবং পরে নাম |

Matching rules: normalise (Unicode NFC, strip zero-width characters, lowercase, map Bangla digits to ASCII, collapse repeated characters); match whole words for English; for Bangla match the stem plus a small set of common suffixes (for example `-রা`, `-কে`, `-ের`, `-টি`, `-গুলো`) so "মজুতদাররা" is caught while plain "মজুত" (stock) is not; return `matches: [{category, term, span}]`.

Quality bar: build a labelled set of at least 100 strings (50 benign, 50 problematic, mixed languages, including tricky benign ones like "the price is guilty free" or the stock word "মজুত"); report precision and recall. Accept false positives for safety (they only cause review). Tests:

| Input | Expected |
|---|---|
| "He is a hoarder" | hold (accusation) |
| "সে একজন মজুতদার" | hold |
| "মজুত করার সময় আর্দ্রতা কমিয়ে রাখুন" | no hold (stock tips) |
| "call 01712345678" | hold (phone) |
| "ফোন ০১৭১২৩৪৫৬৭৮" | hold (phone, Bangla digits) |
| "h o a r d e r" (spaced) | hold after normalisation |
| "Experience: storage worked well in a dry shed" | publish |

## Appendix D: Bangla number parser golden cases

Shared fixture `tests/fixtures/bn_numbers.json`, used by both the TypeScript and Python test suites. Units are converted to kilograms; 1 mon = 37.3242 kg (confirm).

| # | Input | Expected |
|---|---|---|
| 1 | তিন টন | quantity 3000 kg |
| 2 | ৩ টন | 3000 kg |
| 3 | 3 ton | 3000 kg |
| 4 | আঠাশ টাকা | price 28 |
| 5 | ২৮ টাকা | price 28 |
| 6 | দুই হাজার পাঁচশো কেজি | 2500 kg |
| 7 | একশো কেজি | 100 kg |
| 8 | ১০০ কেজি | 100 kg |
| 9 | সাড়ে তিন টন | 3500 kg |
| 10 | আড়াই টন | 2500 kg |
| 11 | দেড় টন | 1500 kg |
| 12 | সওয়া দুই টন | 2250 kg |
| 13 | পৌনে চার টন | 3750 kg |
| 14 | পাঁচ মণ | 186.621 kg |
| 15 | তিন দশমিক পাঁচ টন | 3500 kg |
| 16 | ২.৫ টন | 2500 kg |
| 17 | পঁচিশ টাকা পঞ্চাশ পয়সা | price 25.50 |
| 18 | সাড়ে বারো টাকা | price 12.5 |
| 19 | প্রতি কেজি ত্রিশ টাকা | price 30 per kg |
| 20 | উনত্রিশ | 29 |
| 21 | সাতচল্লিশ | 47 |
| 22 | নিরানব্বই | 99 |
| 23 | এক লাখ কেজি | 100000 kg (then rejected by the range check, not by the parser) |
| 24 | তিন টন আঠাশ টাকা প্রতি কেজি | 3000 kg and price 28 per kg |
| 25 | ৩ টন ২৮ টাকা | 3000 kg and price 28 (ask "per kg or total?" because the per-kg phrase is absent) |
| 26 | পাঁচ হাজার টাকা | ambiguous: total or per kg, return `NEEDS_CLARIFICATION` |
| 27 | তিন পাঁচ | error (no unit, ambiguous) |
| 28 | শূন্য টন | error (not positive) |
| 29 | (empty) | error |
| 30 | মিশ্র "3 টন ২৮ taka" | 3000 kg and price 28 (mixed scripts and words) |

Add at least 30 more: every irregular Bangla number from 1 to 100, thousands and lakhs, mixed units, decimals, common mis-transcriptions seen in the evaluation set.

## Appendix E: Load test plan (k6)

Run against **staging** with a production-sized dataset (seed, for example, 100,000 lots and 50,000 posts, all simulated and clearly in staging only).

| Scenario | Profile | Thresholds (report measured; adjust the thresholds only with evidence) |
|---|---|---|
| Public price read | Ramp 10 to 100 virtual users over 5 min, hold 5 min | p95 under 300 ms, errors under 1% |
| Login and refresh | 20 users, steady, mixed with rate limit hits | p95 under 800 ms; limiter returns 429 not 500 |
| Community feed list | 10 to 60 users | p95 under 500 ms |
| Record sale (write) | 5 to 20 users with idempotent retries | no duplicate lots, p95 under 800 ms |
| Spike | 0 to 200 users in 30 s | Service recovers; 429s acceptable; no crash |
| Soak | 20 users for 60 min | No memory growth trend, outbox lag stable |

Deliverables: script files in `loadtest/`, a report `docs/qa/LOADTEST.md` with raw numbers, hardware, dataset size, and a plain statement "measured on this environment; not a capacity promise".

## Appendix F: Templates

**Pull request template**

```
## What and why
## Work package and gate
## Files changed (key ones)
## Tests added and evidence (paste outputs)
## Rules check R1 to R7 (tick each that applies, describe how it is enforced)
## Schema needs (Migration Proposal attached? yes/no)
## Security and privacy notes
## Accessibility and performance evidence (axe, Lighthouse, bundle size)
## Real, simulated, planned (what changed in the table)
## Not done / follow-ups
## Plain-language summary (5 lines, no overclaiming)
```

**Migration Proposal**

```
Title:
Why (feature and user story):
Tables and columns (name, type, null, default, index, constraints):
Backward compatibility (can old code run on the new schema?): yes/no, how
Expand / backfill / contract plan and which release does each:
Data volume and lock risk (estimated rows, locking operations):
Rollback plan (forward fix steps):
Tests required before merge:
Data map entries added (docs/privacy/DATA_MAP.md):
```

**Incident report**

```
Summary, Impact (who, how long), Timeline (UTC and Asia/Dhaka), Detection,
Root cause, What went well, What went wrong, Where we got lucky,
Action items (owner, due date), Data affected (yes/no, details), Communication sent.
```

**Runbook skeleton** (one per procedure: deploy, rollback, rotate secrets, restore, requeue dead outbox rows, create admin, revoke all sessions, take a feature offline): Purpose, Preconditions, Steps (numbered, copy-pasteable commands), Verification, Rollback, Who to call.

**Restore drill log**

```
Date, Operator, Backup object and age, Decryption ok, Restore elapsed time,
verify_chain result, Row counts vs production snapshot, Problems found, Fixes, Measured RTO and RPO.
```

## Appendix G: Final acceptance (for the claim "production ready")

All must be true on a **real deployment**, with links to evidence:

1. G0 to G7 gates passed.
2. Seven rules R1 to R7 each have a passing automated test in CI.
3. Chain verification passes on production data and still detects a tampered entry in tests.
4. Accounts: self-registration limited to three roles; staff roles assigned by admin only with 2FA; deletion verified end to end.
5. Community: scanner metrics reported; takedown and appeal work; no real names in any public payload.
6. Voice: evaluation report committed with measured numbers; confirmation and allowlist tests pass.
7. UI: Lighthouse mobile 90 or more on main routes; axe clean; Bangla and English parity; installable PWA.
8. Operations: staging and production pipelines; backups running; restore drill logged with measured RTO and RPO; alerts firing correctly in a test; rollback rehearsed.
9. Security: ASVS L1 self-assessment; dependency and image scans clean of high findings; secrets scan clean.
10. Honesty: every user-facing claim reviewed against Section 1.3; the readiness document states what is not validated (Radar calibration, real-world impact, legal review).

## Appendix H: Glossary

| Term | Meaning |
|---|---|
| Lot | A batch of onions followed from farmer to buyer to release, confirmed by both parties |
| Radar | Rule-based screening that raises signals for human review |
| Signal | An "unusual pattern, please review" item; never an accusation |
| Holding Lens | Comparison of holding days against a market and season baseline |
| Evidence pack | Structured case file shown to a moderator, with innocent explanations to check |
| Audit chain | Hash-linked log where each entry stores the previous entry's hash |
| Outbox | Table of side effects written in the same transaction as the business change |
| Idempotency key | Client-generated id that makes a retried request safe |
| Expand/contract | Migration style that keeps old and new code compatible across a release |
| Pseudonym | Random identifier used in audit entries, unlinked from the person on deletion |
| Mon (মণ) | Traditional weight unit, taken as 37.3242 kg in this project (confirm) |
| ASVS | OWASP Application Security Verification Standard |
| RTO and RPO | Measured recovery time and data-loss window |

## Appendix I: Ready-to-send agent prompts, one per work package

Send exactly one at a time, with `MASTER_PROMPT.md` attached. Each prompt ends with: "Follow Section 4.2 definition of done, post your plan first, and do not start the next WP."

**Step 0**
```
Read MASTER_PROMPT.md. Perform the Step 0 repository audit (Section 2). Commit docs/agent/AUDIT.md
and post a plan for WP-0. Do not write feature code yet.
```

**WP-0**
```
Implement WP-0 Foundations and branding (Section 9), tasks 1 to 12, as separate small PRs.
Deliver gate G0 evidence. Rules R1 to R7 enforcement tests are part of this WP.
```

**WP-F1**
```
Implement WP-F1 Platform and early deployment pipeline (Section 10). Result: a merge to develop
deploys to a real staging URL with HTTPS. Provide compose files, Caddyfile, Dockerfiles, CI/CD,
.env.example, runbook v0, and database roles as Migration Proposals where needed. Deliver G1.
```

**WP-A**
```
Implement WP-A Accounts and profiles (Section 11) in this order: registration and OTP, login and
refresh with reuse detection, sessions, password reset, buyer approval, profile and handle,
account deletion, admin role assignment and CLI. Include all tests in 11.13. Deliver G2.
```

**WP-D1**
```
Implement WP-D1 Design system and app shell (Section 12): tokens, component inventory with
stories and a11y checks, navigation, role-based homes, UX states. Respect the bundle budget. Deliver the DoD.
```

**WP-E**
```
Implement WP-E (Section 13): wizard framework, Record a sale wizard, confirm and declare wizards,
lot state machine with guards, next-action function with at least 25 golden cases, stepper,
notifications through the outbox. Deliver G3.
```

**WP-B**
```
Implement WP-B Blog and community (Section 14): data model proposals, posts, likes, comments,
photo pipeline, safety pipeline with measured scanner metrics, reports, takedown and appeal,
share endpoint with Open Graph tags, price chip, R7 architecture test. Deliver G4.
```

**WP-C**
```
Implement WP-C Voice (Section 15): adapters, closed command set, deterministic number parser with
shared fixtures, mandatory confirmation, server allowlist for X-Input-Mode voice, simple mode,
and the 50-utterance evaluation with measured results. Deliver G5. Do not overclaim accuracy.
```

**WP-D2**
```
Implement WP-D2 (Section 16): PWA with the caching table, offline write queue, performance budgets
with Lighthouse CI and bundle checks, accessibility audit, and the public Process page. Deliver G6.
```

**WP-F2**
```
Implement WP-F2 (Section 17): security checklist including staff 2FA, backups, a real restore drill,
k6 baseline, alerts, incident runbooks, retention jobs, legal drafts marked for review, ASVS L1
self-assessment, and the launch checklist. Produce docs/PRODUCTION_READINESS.md. Deliver G7.
Say "production ready" only if Appendix G is fully evidenced.
```

---

**End of document.** Keep this file in the repository, update it when decisions change, and record every deviation in `docs/agent/DECISIONS.md`.
