# Frontend integration guide

## Local setup

Run the backend from `backend/` with `uvicorn app.main:app --reload`. The API is rooted at `/api/v1`; Swagger UI is at `/api/docs` and the OpenAPI document is at `/api/openapi.json`. The Vite app can call same-origin `/api/v1` through its configured development proxy.

For auth, call `POST /auth/register` or `POST /auth/login`, then send `Authorization: Bearer <access_token>` on protected requests. Tokens expire after the configured `ACCESS_TOKEN_EXPIRE_MINUTES`. `POST /auth/logout` revokes all previously issued access tokens for the authenticated user; sign in again for a replacement token. There is no refresh-token endpoint. Public fair-range and market-summary reads do not require a token.

## Current API groups

- `GET /health`
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /users/me`, `GET /buyers`
- `GET /prices/fair-range?district=...&upazila=...&crop=onion`
- `POST /transactions`, `GET /transactions`, `POST /transactions/{id}/confirm`
- `GET /inventory/lots`, `POST /inventory/lots/{id}/declaration`, `POST /inventory/lots/{id}/movements`, `GET /inventory/lots/{id}/history`
- `GET /notifications`
- `GET /public/market-summary?district=...&crop=onion`
- `GET /moderation/radar` (moderator, authority, or admin)
- `POST /moderation/cases`, `GET /moderation/cases`, `POST /moderation/cases/{id}/evidence`, `POST /moderation/cases/{id}/decision`
- `POST /moderation/cases/{id}/appeal`, `POST /moderation/cases/{id}/appeal/decision`
- `POST /knowledge/documents`, `POST /knowledge/documents/{id}/publish` (admin verifies/publishes source-linked material)
- `GET /assistant/answer?question=...&top_k=5` (retrieval-only, exact source excerpts)

The OpenAPI document is authoritative for field types and status codes. Amounts use decimal strings in JSON. Dates use ISO 8601. A transaction creates inventory only after the assigned buyer confirms it. Disputes require a reason. A lot must be declared before stock movements can be recorded.

Moderation cases can be opened by moderators or admins for disputed transactions. Transaction participants and reviewers may add text/reference evidence while the case is open. Moderators record a reasoned decision; only resolved cases can be appealed by a transaction participant. An appeal can be decided once by a moderator. Evidence endpoints store descriptions and references only; binary file upload/storage is not implemented. Radar currently flags configured price outliers, more than five sales from one farmer in 24 hours, and declared lots past their release date with remaining stock. These are explainable screening rules and need human review.

Knowledge documents are private drafts until an admin publishes them. Publishing requires a source URI and marks that the source was reviewed. Retrieval searches only published/verified documents and returns cited excerpts with their content hash and synthetic-data label. The current assistant route is retrieval-only: it does not call a language model or generate an answer. No external source is fetched or invented by retrieval.

## Data and errors

Seeded prices and demo accounts are synthetic and for local development only. Price guidance is cost-plus-margin arithmetic, not an official or validated forecast. Public aggregates suppress groups below five distinct confirmed transactions and farmers. Radar outputs are screening flags and never automatic findings.

Expect standard HTTP errors: 401 for missing/invalid auth or incorrect credentials, 403 for role/ownership violations, 404 for missing records/configuration, 409 for conflicting state transitions, 422 for invalid input or insufficient stock, and 429 when login attempts exceed the configured rolling limits. A 429 login response includes `Retry-After`. Render `detail` as a user-facing error; do not rely on its exact prose.

## Local demonstration data

From `backend/`, run `python -m app.seed`; it creates synthetic data and development-only demo accounts described in the root README. Never use those credentials in deployed environments.
