# Backend completion progress

## Oywon masterplan follow-up — 2026-12-10

Working branch: `be/audit-internal-jobs` (based on `origin/main`; local changes are not pushed).

- Added a production-required internal API key and authenticated `POST /internal/jobs/unconfirmed-lots` so the 48-hour expiry workflow can be invoked by a trusted scheduler.
- Enforced append-only audit events at the database layer for SQLite and PostgreSQL. Added an admin integrity endpoint and `python -m app.verify_audit` CLI that reports broken chains and exits unsuccessfully on corruption.
- Added versioned administrator configuration and price-input updates, with bounded Radar thresholds and an explicit guard against presenting the placeholder storage-duration value as verified data.
- Added CSV bulk-import preview/confirm flows with row-level validation, duplicate detection, expiry, audit events, and buyer-pending sale creation.
- Added transaction idempotency keys and the shared `/lots` workflow aliases documented in the masterplan.
- Added migrations, focused regression coverage, deployment environment updates, and API integration documentation for these features.
- Local verification on 2026-12-10: `python -m pytest backend/tests -q` passed (72 passed, 5 PostgreSQL-only tests skipped on local SQLite); the targeted lot-alias test passed; `python -m pip check` passed; Alembic reports one merged head.
- `git diff --check` passed. Docker is unavailable locally; production PostgreSQL, SMS, object storage, and deployment credentials are not configured, so no live provider or deployment verification is claimed.

Updated: 2026-12-02
Branch: `feature/backend-completion`
Pull request: https://github.com/Oywon/ShwachhaHut/pull/1

## Completed in this increment

- Added participant/reviewer-scoped PDF/JPEG/PNG evidence uploads with a 4 MiB server cap for compatibility with default Vercel function request limits, filename normalization, media signature checks, private S3-compatible object storage, AES-256 server-side encryption request, short-lived attachment URLs, evidence metadata in checksum-covered packages, and cleanup on database failure.
- Added signed SMS webhook delivery for password recovery. OTP values are held only as keyed hashes, expire in ten minutes, permit five attempts, are one-use, use enumeration-resistant request responses, and revoke all previous access tokens on reset.
- New recovery requests invalidate older outstanding codes; a regression test covers stale-code rejection.
- Production signup now requires phone ownership verification before login. Development registrations remain pre-verified, while production registration issues an SMS OTP and returns a pending-verification response without an access token.
- The verification migration marks existing accounts unverified because their stored phone numbers were never confirmed; production users must verify before logging in, while development-mode login remains available.
- Added verification resend/confirm routes with the same rate limits, expiry, attempt caps, one-use code handling, audit events, and account-enumeration protections; recovery cannot be requested for unverified production accounts.
- Added Alembic revisions for file evidence metadata and recovery challenges, Compose/environment placeholders, recovery/storage configuration guidance, frontend integration notes, and focused route tests.
- Local full test suite after the current additions: 59 passed, 5 PostgreSQL-only tests skipped on SQLite. Fresh SQLite migration upgrade, one-revision downgrade, and re-upgrade passed; a legacy-account migration check confirmed historical phone numbers default to unverified.
- SMS adapter tests verify exact webhook payload, HMAC signature, idempotency key, HTTPS/secret requirements, and normalized provider failures.
- Added hashed opaque refresh sessions with 30-day inactivity expiry, a 90-day absolute family lifetime, rotation, replay detection, and revocation on logout/password reset. Refresh tokens are never stored in plaintext.
- Added a PostgreSQL-only simultaneous refresh test requiring one rotation to succeed, replay detection to revoke the resulting family, and the issued access token to become invalid.
- Production registration's OpenAPI now accurately documents `201` token issuance for development and `202` pending verification for production, with separate response schemas and a regression test.
- Hardened deployment configuration: production DB URLs must normalize to synchronous Psycopg 3/PostgreSQL, PostgreSQL pools default to two connections with no overflow, and CORS preflight allows the admin PUT endpoint.
- Documented Vercel environment requirements and a separate pre-deploy Alembic migration step; binary upload cap is 4 MiB to fit the default function request limit.
- Hardened the optional RAG prompt by serializing all source metadata and excerpts as untrusted JSON, escaping markup-like text, and labeling the user question as untrusted query data; regression coverage includes hostile titles, URLs, excerpts, and question text.
- Bounded public dashboard influence to one earliest confirmed sale per farmer/upazila and at most 1,000 kg per farmer; added a repeated-sale adversarial test showing one farmer cannot shift the published bands or price.

- Audited README, project status, FastAPI routes, SQLAlchemy models, security, audit service, seed data, and existing workflow tests.
- Preserved the pre-existing local edits in `backend/app/core/config.py` and `backend/tests/test_workflows.py`.
- Added per-entity writer serialization before reading/appending audit chains, plus monotonic event timestamps for deterministic chain ordering.
- Added thresholded public market summaries (minimum five confirmed transactions and five distinct farmers per group).
- Added an explainable price-threshold Radar screening endpoint restricted to moderator, authority, and admin roles. Flags explicitly require human review.
- Added Alembic configuration and initial schema migration scaffolding.
- Added a backend Docker image, PostgreSQL Compose service, and GitHub Actions backend workflow.
- Added initial frontend integration documentation.
- Added focused tests for public aggregation suppression, visibility at threshold, and Radar role/explanation behavior.
- Added moderator case opening for disputed transactions, participant evidence references, one-time case decisions, participant appeals, appeal decisions, and notifications. Every case transition appends to its audit chain.
- Added a second Alembic revision for moderation cases, evidence, and appeals.
- Removed implicit `create_all` from FastAPI startup so deployed schema evolution is handled through Alembic; corrected the Swagger URL in README.
- Added per-user token versions and `POST /auth/logout`, which revokes all previously issued access tokens. JWT validation requires subject and expiry claims.
- Added migration and regression coverage for token revocation.
- Added persisted failed-login throttling per hashed phone/address pair (10 failures per 15 minutes) and per client address (120 per 15 minutes), with one-day attempt retention and uniform credential errors for unknown accounts.
- Expanded Radar with explainable 24-hour farmer transaction-burst and declared-stock past-release indicators; added rule tests.
- Added a PostgreSQL CI matrix and a PostgreSQL-only concurrent audit append test. Test configuration can target a dedicated `TEST_DATABASE_URL` and never deletes a PostgreSQL database file path.
- Added a PostgreSQL-only concurrent inventory release test that races two 7 kg releases against a 10 kg lot and verifies the remaining stock and audit chain.
- Added source-tracked knowledge document drafts, admin publication, content hashes, and bilingual lexical RAG retrieval that returns exact source excerpts and labels synthetic content. The assistant makes no generated-answer claim while no LLM provider is configured.
- Added a separate Streamable HTTP MCP server with three explicitly read-only tools for price guidance, privacy-filtered summaries, and published source retrieval; added a Docker Compose service and client integration tests.
- Added optional local Ollama answer generation over retrieved public excerpts, with structured output and citation-ID validation. The default remains retrieval-only when no local model is configured.
- Added a database-backed notification webhook outbox dispatcher for optional n8n delivery, HMAC signatures, idempotency keys, retry limits, and recipient-only mark-read API.
- Updated FastAPI to a Starlette-compatible release range for the MCP SDK and documented optional Ollama settings in `.env.example`.

## Current limitations and remaining work

- Binary evidence storage and participant/reviewer access controls are implemented. Live S3-compatible provider integration, malware scanning, provider retention configuration, and production object-store policy have not been configured or verified.
- Radar now flags repeated identical sale terms, links transaction-level flags to moderator cases, and returns rule thresholds; additional discrepancy rules, validation, and broader evaluation remain.
- Public aggregation is intentionally coarse but needs adversarial differencing review and broader privacy analysis before deployment.
- Embedding/vector/hybrid retrieval, document-file ingestion, and RAG evaluation remain pending; current retrieval is lexical.
- Phone verification, password recovery OTP, and rotating refresh sessions are implemented; live SMS-provider delivery remains pending. Email recovery is not implemented.
- Expand metrics/tracing beyond request IDs, complete deployment hardening, and define API versioning/deprecation policy.
- Continue implementation in this PR with reviewable increments; do not describe the backend as complete while the items above remain.

## Verification status

- `python -m pytest -q`: 37 passed, 4 PostgreSQL-only concurrency tests skipped on local SQLite.
- `python -m pip check`: no broken requirements.
- `alembic upgrade head` against a fresh SQLite database: passed.
- `alembic upgrade head` from initial to moderation revision: passed.
- Live Uvicorn smoke check: `/api/v1/health`, `/api/docs`, `/api/openapi.json`, and threshold-suppressed public summary returned successfully.
- Commit `4caf21b` was pushed to `feature/backend-completion`, and PR #1 was opened against `main`.
- GitHub Actions on commit `d837871` passed both SQLite and PostgreSQL jobs, including the PostgreSQL concurrent audit append test.
- GitHub Actions on `5d5a90d` passed SQLite and exposed a PostgreSQL-only assertion-format mismatch in the inventory race test; the API returned the correct numeric remaining quantity (`3.0`). The assertion now compares numeric values; later PostgreSQL runs passed.
- GitHub Actions on `bd12ff6` passed SQLite and exposed a missing model import in the competing-confirmation test; fixed in `35e3f92`.
- GitHub Actions on `f6106f5` passed SQLite and exposed a missing `datetime` import in the concurrent expiry test; fixed in the follow-up.
- GitHub Actions on `fd4d343` passed both database test jobs, the PostgreSQL migration downgrade/re-upgrade round trip, and the container build.
- Added a PostgreSQL-only competing-confirmation test asserting one successful confirmation, one conflict, exactly one inventory lot, and a valid transaction audit chain.
- Added admin-only price input upsert and append-only market observation APIs, with synthetic labeling by default, a database uniqueness constraint for crop/location keys, and hash-linked audit events.
- Added explicit OpenAPI response schemas for price inputs and market observations.
- Moderators can refer pending, confirmed, or disputed transactions from Radar into source-labeled cases; flags link back to existing cases.
- Hardened the synthetic demo seeder to refuse non-development environments and generate a one-time random password unless a development-only `DEMO_PASSWORD` is supplied; existing demo account passwords are not reset.
- Fixed registration duplicate checks to use the trimmed phone value that is persisted, with a regression test for whitespace variants that previously could surface as a database error.
- Bounded login phone and password input lengths to reject oversized credentials before password hashing work; added request validation coverage.
- Keyed login throttle bucket identifiers with the application secret to prevent offline guessing of phone/IP hashes from the database.
- Added a moderator/admin-only evidence package endpoint containing case and transaction details, submitted evidence, appeal state, and both audit chains with integrity flags; tests cover authorization and valid chain export.
- Evidence package responses include a deterministic SHA-256 checksum over the exported JSON content.
- Evidence-package exports preserve malformed audit payload bytes and report invalid chain status instead of failing with a server error.
- Added separate liveness and database-readiness endpoints; the API container health check now waits for a successful database query.
- Extracted the 48-hour pending-sale expiry into a reusable service, exposed an admin-only trigger, and added an operator CLI command for scheduled execution.
- Expiry maintenance regression test verifies role enforcement and an overdue transaction can be expired without a participant listing transactions.
- Added a PostgreSQL-only concurrent expiry worker test asserting a single state transition, audit event, and notification pair.
- RAG now verifies each published document's stored SHA-256 before retrieval and excludes content whose bytes no longer match its approved digest.
- Coarsened public market summaries to count and quantity bands and BDT 5 average-price rounding while retaining minimum five-transaction/farmer suppression.
- Added adversarial privacy coverage proving five sales from one farmer remain suppressed.
- Removed the obsolete shared demo password from README and documented the seeder's development-only random-password behavior.
- Added request IDs and privacy-conscious request completion logs; bodies, headers, query parameters, and phone values are omitted.
- Added participant-authorized transaction audit history with a hash-chain integrity flag.
- Hardened the backend image to run as a non-root user and excluded environment files, local databases, and test artifacts from the Docker build context.
- Replaced the Docker image-only CI check with a disposable Compose smoke test that starts PostgreSQL, API, and MCP services, probes health/readiness/OpenAPI, and verifies the API container runs non-root.
- Refreshed the root README endpoint table for logout, inventory, moderation evidence/appeal decisions, maintenance, readiness, and public aggregation privacy behavior.
- Added transaction, confirmation/dispute, and inventory request examples to the frontend integration guide.
- Added placeholder-only request examples to OpenAPI schemas and a regression test that the generated Swagger document includes them.
- Added placeholder-only examples for price management, moderation, appeal, and knowledge-ingestion schemas; knowledge examples avoid asserting a fabricated source.
- Local MCP Streamable HTTP smoke check listed all three read-only tools and returned a suppressed public summary successfully.
- Alembic upgrade to the notification delivery tracking revision passed on SQLite.
- Docker Compose YAML parses. Docker is not installed locally, so Compose services were not started.
- Added GitHub Actions to build and start the backend services in a disposable Compose stack.
- GitHub Actions on `1a57745` passed both SQLite and PostgreSQL test jobs and the Docker image build, including all three PostgreSQL-only concurrency tests.
- Alembic `upgrade head`, `downgrade base`, `upgrade head` round trip passed on a scratch SQLite database.
- GitHub Actions on `f09516e` passed both SQLite and PostgreSQL test jobs and the Docker image build after the database readiness probe was added.
- GitHub Actions on `58358b2` passed SQLite and PostgreSQL test jobs, the PostgreSQL migration downgrade/re-upgrade round trip, and the Docker image build.
- GitHub Actions on `844ae48` passed SQLite, PostgreSQL (including the migration round trip), and the full Compose smoke test for PostgreSQL, API, and MCP.
- GitHub Actions on `24251ac` passed SQLite, PostgreSQL with the new price-key migration round trip, and Compose smoke tests including non-root API runtime.
- GitHub Actions on `4672880` passed SQLite, PostgreSQL with both new schema revisions, and the Compose smoke test.
- GitHub Actions on `75cb61a` passed SQLite, PostgreSQL, and Compose after adding case-source linking, transparent Radar thresholds, and remaining OpenAPI examples.
- `python -m pytest -q` after current code changes: 37 passed, 4 PostgreSQL-only skipped on local SQLite.
- Local SQLite `upgrade head → downgrade base → upgrade head` migration round trip passed.
- Local fresh-database migration round trip also passed after adding price-input uniqueness and moderation-case source revisions.
- Docker Compose was exercised by GitHub CI; it is not installed locally.
- Production deployment has not been run or verified.
- Current requested preparation remains local/un-deployed. No S3, SMS webhook, production PostgreSQL, or production secret credentials were supplied; production delivery/deployment verification requires those values in deployment settings.
- Latest local verification: `pytest backend/tests -q` reported 59 passed and 5 PostgreSQL-only skips; `python -m pip check` and Compose YAML parsing passed.
- The migration chain through `6c9f4e2b8a15` passed fresh SQLite upgrade, one-revision downgrade, and re-upgrade; a legacy-row check confirmed `phone_verified=0` after the backfill migration.
- GitHub Actions run [46821735166](https://github.com/Oywon/ShwachhaHut/actions/runs/46821735166) for code commit `cc60b66` passed SQLite tests, PostgreSQL tests (including the new refresh replay race), and the PostgreSQL/API/MCP Compose smoke test. The Vercel Preview Comments check also completed successfully. The current branch head adds only this progress note after the verified code commit.
