# Matir Hat (মাটির হাট)

## Run the local demo

Open **Start Showcase.cmd** on Windows and visit [demo sign-in](http://127.0.0.1:4187/login). Click **Sign in** with the prefilled username and password, both `123456`. Any new fictional username with that password opens a farmer dashboard. Use [demo signup](http://127.0.0.1:4187/register) to choose a buyer or consumer role. Reuse the same username to return to that account.

All demo users share access to these fictional accounts. Closing the server discards the data. Demo buyers are pre-approved. The launcher uses no SMS, external email or production database. To use the separate sample staff accounts printed in the terminal, select **Use phone or email**. The regular API does not expose the showcase endpoint.

With the local demo running and Playwright Chromium installed, run `node tools/test_showcase.mjs` to check the login and signup screens, session refresh and sign-out. It creates fictional test accounts on the disposable server.

For a fresh checkout use Python 3.11 and Node 24. Install `python -m pip install -r backend/requirements.txt`, run `npm ci` and `npm run build`, then `python tools/local_app.py`. Rebuild after changing the frontend. The developer server below is separate from the disposable demo.

[Current release checks](docs/PRODUCTION_READINESS.md) · [Account verification and remaining work](docs/agent/WP-A.md) · [Session and identity configuration](docs/security/SESSIONS.md) · [WP-0 verification and limitations](docs/agent/WP-0.md) · [Baseline audit](docs/agent/AUDIT.md) · [Runtime flags](docs/flags.md) · [Data map](docs/privacy/DATA_MAP.md)

This branch is under review. Apply migrations with `python -m alembic upgrade head` from `backend` before starting the API. For local development run `python -m uvicorn app.main:app` there and `npm run dev` at the repository root. Configure BRAND_NAME_BN, BRAND_NAME_EN, BRAND_TAGLINE_BN, BRAND_TAGLINE_EN and SUPPORT_EMAIL on the server. The interface reads public settings from `/api/v1/config`.

### A Bangla-First Agricultural Market Transparency Platform

Matir Hat is an agricultural market transparency platform designed to improve fair-price awareness, transaction accountability, and stock visibility in Bangladesh's agricultural supply chain.

The platform aims to help farmers make informed selling decisions while making agricultural transactions more transparent through buyer-confirmed records, inventory tracking, and auditable stock histories.

> **Project status** · The local pilot includes account verification adapters, guided sales, buyer confirmations, community moderation, Bengali voice controls and offline price access. See [release checks](docs/PRODUCTION_READINESS.md) for current evidence and the outstanding hosted launch requirements.

---

## Table of Contents

- [Key Objectives](#key-objectives)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Backend Setup](#backend-setup)
  - [Frontend Setup](#frontend-setup)
- [Vercel Multi-Service Deployment](#vercel-multi-service-deployment)
- [Development Accounts](#development-accounts)
- [Available API Endpoints](#available-api-endpoints)
- [Current Implementation Notes](#current-implementation-notes)
- [Environment Configuration](#environment-configuration)
- [Security Considerations](#security-considerations)

---

## Key Objectives

Matir Hat is being developed around the following objectives:

- **Fair-Price Awareness:** Provide an explainable agricultural fair-price range based on configured production costs, margins, and market observations.
- **Transaction Transparency:** Maintain transaction records that require confirmation from both farmers and buyers.
- **Inventory Visibility:** Track declared stock, storage information, and stock movements.
- **Tamper-Evident Records:** Maintain verifiable transaction histories using a hash-linked audit mechanism.
- **Market Accountability:** Support future monitoring and review of unusual inventory and market activity.
- **Accessibility:** Build a Bangla-first experience suitable for farmers and other agricultural market participants.

The initial development scope focuses on onion markets in Faridpur, Bangladesh.

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Python, FastAPI |
| Database | SQLite (local development), PostgreSQL (deployment) |
| API Documentation | OpenAPI / Swagger UI |
| Package Management | npm, pip |
| Development Environment | Windows PowerShell |

---

## Getting Started

Follow these instructions to run Matir Hat locally.

### Prerequisites

Ensure the following tools are installed:

- Python 3.11+
- Node.js 20.19+ or 22.12+
- npm
- Git (recommended)

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd SwachchhaHut
```

Replace `<YOUR_REPOSITORY_URL>` with the actual repository URL.

### 2. Backend Setup

Open PowerShell and navigate to the backend directory:

```powershell
cd C:\Users\Oywon\Desktop\SwachhaHut\backend
```

Create and activate a Python virtual environment:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the required dependencies:

```powershell
pip install -r requirements.txt
```

Create the environment configuration file:

```powershell
Copy-Item .env.example .env
```

Apply the schema migrations, then seed synthetic development accounts and data:

```powershell
alembic upgrade head
python -m app.seed
```

Start the FastAPI development server:

```powershell
uvicorn app.main:app --reload
```

The backend will be available at:

- **API Base:** http://localhost:8000
- **Interactive API Documentation:** http://localhost:8000/api/docs
- **Alternative API Documentation:** http://localhost:8000/api/redoc

To start the optional read-only MCP server in another terminal, activate the same environment and run:

```powershell
python -m app.mcp_server
```

MCP clients connect to `http://localhost:8766/mcp`. The server exposes only fair-price guidance, thresholded public market summaries, and excerpts from admin-published sources. Alternatively, `docker compose up --build` from `backend/` starts PostgreSQL, the REST API, and MCP together.

### 3. Frontend Setup

Open a separate PowerShell window and navigate to the project root:

```powershell
cd C:\Users\Oywon\Desktop\SwachhaHut
```

Install the frontend dependencies:

```powershell
npm install
```

Start the Vite development server:

```powershell
npm run dev
```

Open the local URL displayed in your terminal (typically `http://localhost:5173`).

The Vite development server is configured to proxy `/api` requests to the backend running at `http://localhost:8000`.

## Vercel multi-service deployment

The root `vercel.json` defines two services: `app` (Vite at `/`) and `backend` (FastAPI routed publicly under `/api/*`). The API already mounts its routes at `/api/v1`, and the frontend uses the same-origin `/api/v1` path. Browser requests enter through Vercel's public rewrite; neither service makes a server-side call to the other, so no service binding is needed.

Before deploying, configure these Vercel project environment variables for **Production** (and Preview if desired):

- `APP_ENV=production`
- `DATABASE_URL` set to a persistent managed PostgreSQL URL. SQLite is rejected in production because Vercel function storage is ephemeral.
- `SECRET_KEY` set to a unique random value of at least 32 characters. Do not commit it or share it in chat.
- `CORS_ORIGINS` set to the frontend origin(s) only if cross-origin browser access is needed; same-origin `/api` routing does not require CORS.
- `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_SECRET` for production phone verification and password recovery. The URL must use HTTPS and the secret must be at least 32 characters.
- `EVIDENCE_S3_BUCKET`, `EVIDENCE_S3_REGION`, and deployment-managed S3 credentials (or a supported workload identity) for moderation file evidence. Keep the bucket private.
- Optional `DB_POOL_SIZE` and `DB_MAX_OVERFLOW` to tune the small PostgreSQL connection pool; defaults are 2 and 0.

The backend accepts `postgres://` and `postgresql://` provider URLs and routes them through the installed Psycopg 3 SQLAlchemy driver.

Apply migrations from a trusted deployment job with the production `DATABASE_URL` before shifting traffic, for example `cd backend && alembic upgrade head`. The Docker Compose entrypoint also migrates before starting the API; Vercel's FastAPI service is deployed as a Function and should use a separate migration step.

The Vercel project `oywons-projects/swachchhohat` is linked to this local checkout. Production deployment is pending a persistent `DATABASE_URL`; the local Vercel build has not completed on Windows because the CLI could not create package symlinks. No production deployment has been verified.

---

## Development Accounts

The database seed script creates the following development-only accounts. On the first seed run, it generates a random shared password and prints it once. To choose a local password explicitly, set `DEMO_PASSWORD` in the development shell before running the seeder. Existing demo account passwords are not reset by later seed runs.

| Role | Phone Number |
|---|---|
| Farmer | +8801700000001 |
| Buyer | +8801700000002 |
| Moderator | +8801700000003 |
| Authority | +8801700000004 |
| Administrator | +8801700000005 |

**Important:** The seeder refuses to run unless `APP_ENV=development`. These accounts are intended exclusively for local development and demonstration. Never reuse their credentials in a deployed environment.

Phone number and OTP verification are not currently implemented.

The seeded Faridpur price inputs and market observations are simulated data. They are explicitly intended for development and demonstration, not as verified market information.

---

## Available API Endpoints

The current backend provides the following API functionality under `/api/v1`.

### Authentication and User Management

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a new user |
| POST | `/auth/phone-verification/request` | Resend an OTP for an unverified account |
| POST | `/auth/phone-verification/confirm` | Verify the registered phone number |
| POST | `/auth/login` | Authenticate a user |
| POST | `/auth/logout` | Revoke all current access tokens for the user |
| POST | `/auth/password-reset/request` | Request an enumeration-resistant recovery OTP through the configured SMS webhook |
| POST | `/auth/password-reset/confirm` | Set a new password with a one-time recovery code and revoke prior tokens |
| POST | `/auth/refresh` | Rotate an opaque refresh token and issue a short-lived access token |
| GET | `/users/me` | Retrieve the authenticated user's profile |

### Fair-Price Information

| Method | Endpoint | Description |
|---|---|---|
| GET | `/prices/fair-range` | Retrieve the configured fair-price range |
| PUT | `/admin/prices/cost-input` | Admin upsert of source-labeled cost and margin inputs |
| POST | `/admin/prices/observations` | Admin append of a source-labeled market observation |

### Transactions

| Method | Endpoint | Description |
|---|---|---|
| POST | `/transactions` | Create a transaction |
| GET | `/transactions` | Retrieve transaction records |
| POST | `/transactions/{id}/confirm` | Confirm a transaction |
| GET | `/transactions/{id}/history` | Inspect participant-visible transaction audit history |
| POST | `/maintenance/transactions/expire-pending` | Admin-triggered expiry of unanswered sales past 48 hours |

### Inventory Management

| Method | Endpoint | Description |
|---|---|---|
| GET | `/inventory/lots` | Retrieve inventory lots |
| POST | `/inventory/lots/{id}/declaration` | Submit an inventory declaration |
| POST | `/inventory/lots/{id}/movements` | Record a stock release or loss |
| GET | `/inventory/lots/{id}/history` | Retrieve and verify an inventory lot's audit history |

### Notifications

| Method | Endpoint | Description |
|---|---|---|
| GET | `/notifications` | Retrieve notifications for the authenticated user |
| POST | `/notifications/{id}/read` | Mark one of the authenticated user's notifications as read |

### Moderation, public summary, and source retrieval

| Method | Endpoint | Description |
|---|---|---|
| GET | `/public/market-summary` | Return only market groups meeting the privacy threshold |
| GET | `/moderation/radar` | Return explainable screening indicators for authorized reviewers |
| POST / GET | `/moderation/cases` | Open disputed-transaction reviews and list moderator cases |
| POST | `/moderation/cases/{id}/evidence` | Add text/reference evidence to an open case |
| POST | `/moderation/cases/{id}/evidence-files` | Upload private PDF/JPEG/PNG evidence to configured S3-compatible storage |
| GET | `/moderation/evidence-files/{file_id}/download` | Create a participant/reviewer-authorized five-minute download URL |
| GET | `/moderation/cases/{id}/evidence-package` | Export evidence, appeal state, and audit-chain checksums for staff review |
| POST | `/moderation/cases/{id}/decision` | Record a reasoned moderator decision |
| POST | `/moderation/cases/{id}/appeal` | Submit a participant appeal |
| POST | `/moderation/cases/{id}/appeal/decision` | Record the moderator's appeal decision |
| POST | `/knowledge/documents` | Add a private source document draft |
| POST | `/knowledge/documents/{id}/publish` | Admin review and publication for retrieval |
| GET | `/assistant/answer` | Retrieve cited excerpts; optionally generate through configured local Ollama |

The assistant defaults to retrieval-only. To enable optional local model generation, set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in `backend/.env` after installing/running Ollama locally. The API only uses published source excerpts and accepts generated text when its cited source IDs match retrieved citations. No paid provider is needed.

For optional n8n delivery, set `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET`, then schedule `python -m app.dispatch_notifications` from `backend/`. Notifications remain database-only when these settings are empty. Production webhooks must use HTTPS and verify the HMAC signature.

For complete request parameters, response schemas, and interactive testing, visit the Swagger documentation at:

http://localhost:8000/api/docs

The public dashboard summary is available at `GET /api/v1/public/market-summary`. Moderator Radar screening and dispute review endpoints are documented in the same OpenAPI reference. See [`backend/FRONTEND_INTEGRATION.md`](./backend/FRONTEND_INTEGRATION.md) for the current endpoint groups and workflow notes.

The public dashboard suppresses groups with fewer than five distinct farmers, uses only each farmer's earliest confirmed sale per upazila, caps that sale's quantity contribution at 1,000 kg, rounds the equal-contributor average to the nearest BDT 5, and reports count/quantity bands instead of exact totals. The response includes its contribution method. `GET /api/v1/health` is a liveness probe; `GET /api/v1/ready` verifies database connectivity.

---

## Current Implementation Notes

### Database Configuration

SQLite is used by default for local development.

To use PostgreSQL, configure the `DATABASE_URL` variable in your backend `.env` file with a valid PostgreSQL connection string.

Production database schema changes must be managed through Alembic migrations before deployment.

### Fair-Price Calculation

The current fair-price calculation uses configurable inputs, including:

- Production cost
- Reasonable profit margin
- Configured price-range inputs

The calculation is designed to be explainable. However, it is currently a demonstration formula and should not be interpreted as an economically validated forecasting model or an official agricultural market price.

### Transaction Confirmation

The current transaction workflow supports transaction creation and buyer confirmation.

### Inventory Audit History

Inventory lot histories use a hash-linked audit mechanism. The history endpoint checks the integrity of the recorded hash chain.

This provides tamper-evident records; it should not be interpreted as an absolute guarantee against privileged database modification or system compromise.

### Simulated Data

Seeded Faridpur price inputs and market observations are simulated.

The application must distinguish simulated information from verified market observations and user-submitted transactions.

---

## Environment Configuration

The backend uses a `.env` file for environment-specific configuration.

Start with the provided template:

```powershell
Copy-Item .env.example .env
```

Important configuration variables include:

| Variable | Purpose |
|---|---|
| `APP_ENV` | Application environment |
| `SECRET_KEY` | Application signing key |
| `DATABASE_URL` | Database connection string |
| `CORS_ORIGINS` | Allowed frontend origins |

### Production Requirements

Before deploying the backend, configure:

- `APP_ENV=production`
- A strong `SECRET_KEY` containing at least 32 characters
- A valid production `DATABASE_URL`
- A restricted `CORS_ORIGINS` value containing only trusted frontend origins

In development mode, the application generates an ephemeral signing key when `SECRET_KEY` is not configured. Production deployments must explicitly provide a persistent secret key.

Never commit `.env` files or production secrets to GitHub.

For Vercel's same-origin frontend/API routing, `VITE_API_BASE_URL` can be left unset. If explicitly configured, use:

```env
VITE_API_BASE_URL=/api/v1
```

Do not set a Vercel service binding URL in this frontend variable; the browser reaches the backend through the public `/api/*` rewrite.

---

## Security Considerations

- Development credentials must never be reused in production.
- Production deployments must use a persistent, secure signing key.
- CORS should allow only trusted frontend origins.
- Database schema changes should be applied through migrations.
- User-submitted information should be validated before processing.
- Simulated data must never be presented as verified market information.
- Transaction and inventory records should retain their audit history.

---

## Project Vision

Matir Hat aims to make agricultural markets more transparent, accessible, and accountable.

By combining fair-price awareness, verified transaction records, inventory visibility, and data-driven market monitoring, the platform seeks to strengthen farmers' bargaining power and support a more transparent agricultural supply chain in Bangladesh.

**Matir Hat — Building a Fairer and More Transparent Agricultural Market.**
