# Matir Hat repository audit · 2026-12-21

## Baseline and provenance

Fetched all refs and pruned stale remote refs. Inspected the latest 20 commits and remote branches. This checkout tracks origin/develop at 80188de (merge #15). The previous checkout has local edits on feature/backend-completion, so this review uses a separate worktree. The frontend is at the repository root. The supplied master prompt is archived alongside this audit.

| Measurement | Result |
|---|---|
| Python 3.11, backend, python -m pytest -q | 91 passed, 5 PostgreSQL-only skips, 47.47 s on SQLite |
| Alembic | 12 files in backend/migrations/versions, one head 6c9f4e2b8a15 |
| SQLAlchemy metadata | 17 tables |
| FastAPI OpenAPI | 40 operations, 38 paths excluding framework documentation |
| Node 24, npm ci and npm run build | Pass, entry JS 344.01 kB raw / 104.67 kB gzip, CSS 6.48 kB gzip |
| Frontend test discovery | Zero tracked Vitest tests. No Vitest dependency or test script |
| Compose | backend/docker-compose.yml inspected. Docker CLI unavailable here, runtime and config checks pending |

The frontend uses React, TypeScript, React Query, Recharts and CSS. No installed Tailwind or react-i18next. The API already has local model and source retrieval, S3 and SMS webhook adapters, rotating sessions, audit chains, moderation, evidence, price and inventory endpoints. The two MCP registries have three public and four staff tools. A configured adapter alone supplies no evidence of provider delivery.

## Integration status

GitHub search under the legacy repository name returned 422. Repository metadata resolved the canonical name Oywon/Matir_Hut. A second search located 25 PRs. #24 (fair-price branch integration) and #25 (trends and discussion) are open. Compared fetched trees, history and PR refs. Status below refers to develop.

| Feature | Status | Evidence |
|---|---|---|
| Price Proof | absent | Cost-plus range exists, no named proof workflow |
| Lot Passport | absent | Separate sale and inventory histories |
| Tiered Radar | absent | Rule flags exist. PR #14 screening branch is outside develop |
| Holding Lens | absent | Overdue release flag only |
| Impact Simulator | absent | No simulator route |
| Guided Demo | absent | Merged on main via c140fa6, outside this base |
| Anomaly generator | absent | Seed has no planted alert, also noted in PROJECT_REPORT |

Separate work on trends and community (#25) is outside this base. Do not silently merge its demo data.

## Risk register

- Settings read APP_ENV, DATABASE_URL, SECRET_KEY, ACCESS_TOKEN_EXPIRE_MINUTES and CORS_ORIGINS. Separate reads include DB_POOL_SIZE, DB_MAX_OVERFLOW, MCP_HOST/PORT/ALLOWED_HOSTS/ALLOWED_ORIGINS, EVIDENCE_S3_* credentials, SMS_WEBHOOK_*, N8N_WEBHOOK_*, OLLAMA_*, DEMO_PASSWORD and VITE_API_BASE_URL. APP_ENV can disagree with ENV. No enforced DEBUG or DEMO_MODE setting. Wildcard origins are accepted.
- Targeted SECRET/PASSWORD/TOKEN scan found a dummy password hash, example and CI test credentials and a generated development secret. No live credentials identified by this limited scan. A full history scan remains outstanding.
- MCP shares DB privileges in Compose. Login and verification counters exist but no general per-user limits or budget. Access token is in sessionStorage. Buyer registration has no approval guard. No staff MFA. Authority can read unfiltered Radar.
- Radar reads cost inputs once per sale. Case listing does two queries per case for evidence and appeals. Assess composite indexes for observation location/time, transaction buyer/status/time and public group filtering with PostgreSQL plans.
- Simulated records can survive a configuration switch. Raw validation errors can expose inputs. Old UI has inline copy and mock fallbacks. Audit actor references and identity data require privacy migration.

## Schema gap inventory for migration owner

| Package | Additions or extensions |
|---|---|
| 0 | feature_flags (key, enabled, updated_at), idempotency (actor, key, digest, status, response, expiry), outbox (topic, payload, dedupe, status, attempts, next attempt, timestamps) |
| F1 | owner, app, read-only MCP views, backup grants |
| A | users status/deleted_at, encrypted user_identities and lookup HMAC, otp_challenges with purpose and consumption, auth_sessions with device and last seen, refresh session link and usage, profiles with handle/district/language/avatar/visibility/replies, buyer_verifications and reviewer history, actor_pseudonyms, audit actor pseudonym and role, deletion_requests and grace timestamps |
| E | sale variety/market, confirmation deadline and reason, disputes and transition events, reminder dedupe, notification key/params, approval history |
| B | posts including category, slug, state, chip and timestamps, post_photos, media ownership, post_likes, threaded comments, unique reports, content_holds, moderation_actions and appeals |
| F2 | encrypted staff TOTP credentials and hashed recovery codes, retention indexes |

## Rules at baseline

| Rule | Existing tests | Missing |
|---|---|---|
| R1 | price inputs, retrieval and local model tests | dependency boundary |
| R2 | MCP protocol and role tests | database-level write denial |
| R3 | none for lexicon | bilingual scanner |
| R4 | test_seed blocks production seed | startup and write guards |
| R5 | test_public_and_radar covers five-farmer privacy and quantity caps | strict serializer allowlist and community |
| R6 | request log and login bucket privacy | deletion, EXIF and column map |
| R7 | no community on develop | import and FK checks |

## Plan for WP-0

Add regression tests first. Centralise settings, brand, problem responses, request tracing and production data checks. Add the scanner, policy matrix and additive migration for flags, idempotency and outbox. Connect frontend branding, translated errors, generated API types and CI checks. Re-run migration, API, frontend and browser tests. Keep G0 open until merge and evidence are verified.
