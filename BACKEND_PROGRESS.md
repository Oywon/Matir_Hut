# Backend completion progress

Updated: 2026-12-02
Branch: `feature/backend-completion`
Pull request: https://github.com/Oywon/ShwachhaHut/pull/1

## Completed in this increment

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

## Current limitations and remaining work

- Evidence packages currently support text/reference descriptions only; secure binary uploads, scanning, retention, and access controls remain unimplemented.
- Radar still needs additional discrepancy/calibration rules, case-linked review outcomes, thresholds informed by validated data, and broader evaluation.
- Public aggregation is intentionally coarse but needs adversarial differencing review and broader privacy analysis before deployment.
- AI/RAG/MCP integrations, document ingestion, external adapters, OTP, session revocation, rate limiting, and account recovery remain pending.
- Await the PostgreSQL CI result for the inventory release race; then extend the race tests to confirmation and verify migration downgrade on PostgreSQL.
- Add production observability, deployment hardening, API versioning/deprecation policy, and complete OpenAPI examples.
- Continue implementation in this PR with reviewable increments; do not describe the backend as complete while the items above remain.

## Verification status

- `python -m pytest -q`: 16 passed, 2 PostgreSQL-only concurrency tests skipped on local SQLite.
- `alembic upgrade head` against a fresh SQLite database: passed.
- `alembic upgrade head` from initial to moderation revision: passed.
- Live Uvicorn smoke check: `/api/v1/health`, `/api/docs`, `/api/openapi.json`, and threshold-suppressed public summary returned successfully.
- Commit `4caf21b` was pushed to `feature/backend-completion`, and PR #1 was opened against `main`.
- GitHub Actions on commit `d837871` passed both SQLite and PostgreSQL jobs, including the PostgreSQL concurrent audit append test.
- Production deployment has not been run or verified.
