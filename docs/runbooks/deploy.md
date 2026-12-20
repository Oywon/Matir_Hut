# Deployment runbook v0

## Local verification

Use a clean checkout, Python 3.11, Bash, Docker with BuildKit and a current Compose v2 supporting !override. Run from the repository root.

```sh
python deploy/local_env.py
bash deploy/stack.sh start
curl -fsS http://localhost:8080/api/v1/ready
bash deploy/stack.sh ps
bash deploy/stack.sh down
```

The helper exclusively creates deploy/.env.local with random local credentials. Reuse it with the same volumes. Never expose the rendered Compose config or transfer local data to a hosted system. Use the staging file as the base, demo to add PostgreSQL and dev to add MinIO and local builds. For demo omit the dev overlay, use ENV=demo, isolated storage and prebuilt images. The public MCP process is internal. The worker polls the existing optional signed notification webhook and observes the outbox. Delivery from the new outbox is pending.

## Hosted setup

Use a separate empty PostgreSQL database per environment. Supply the four MH_*_PASSWORD values through a secret manager for the administrator session. Run psql with ON_ERROR_STOP against this database and deploy/bootstrap.sql once. Managed providers may require their role management interface. Never run bootstrap against an existing shared database. Use direct TLS connections for migrations. Keep the owner URL in the one-off job only. Only the restricted public MCP registry uses the reporting views. Do not enable the staff MCP registry with these credentials.

Copy .env.example to a private host file with mode 600. Set ENV=staging, HTTPS public URL, exact origins, SITE_ADDRESS hostname, independent secrets, mh_app and mh_mcp_ro URLs and a private S3 bucket with read, write, delete and bucket inspection permissions. Set up encryption at rest. Use a private Redis network or rediss URL. Route DNS to Caddy and open TCP 80 and 443 and UDP 443. Keep database, object storage, worker and MCP ports off the public network. Use compose.prod.yml as an additional overlay for approved production releases.

Before starting runtime services, run the migrate profile entry as a one-off with DATABASE_URL_MIGRATE. It serializes upgrades with a transaction lock and applies grants in the same transaction. Revoke bootstrap access after setup. Never use the runtime URL for migrations or the owner URL for the API. Verify audit update and delete are denied and the MCP role can only read the four approved views.

## Vercel preview

The linked swachchhohat project deploys develop to a protected preview. Keep production on main. Leave protection enabled. Set branch-specific preview variables for develop only. Use ENV=staging after PostgreSQL is provisioned, a random SECRET_KEY, PUBLIC_BASE_URL and CORS_ORIGINS matching the alias, DATABASE_URL with mh_app, REDIS_URL with TLS and STORAGE_PROVIDER=vercel-blob. The private preview store is shared by the project's previews. Only disposable fixtures are allowed. Never inject the owner database URL or bootstrap credentials into preview builds.

Run the same migration job on the isolated database before testing a new preview. A hosted function alone does not run the persistent worker or MCP services. Check the merged SHA, deployment log, valid certificate and both probes using authorized preview access. A sign-in redirect, cached page, liveness alone or a successful build leaves G1 open.

## Opt-in release workflow

Vercel runs independently. Leave CONTAINER_STAGING unset until a host is ready. When enabled, the workflow waits for backend, browser, stack and quality checks, publishes the scanned SHA images to GHCR and deploys over SSH. A release tag must point to a staged commit reachable from main. Preserve that SHA when integrating releases.

Prepare separate hosts with Docker Compose, Python 3, Bash, flock, curl, GHCR read access and an outer Caddy. In each GitHub environment set DEPLOY_HOST to user@hostname, DEPLOY_HOST_KEY to a verified known_hosts line and DEPLOY_KEY to a dedicated SSH key. Restrict branches. Set CONTAINER_STAGING=enabled only for an approved deployment. Require production reviewers and prevent self-review before setting PRODUCTION_REVIEW_GATE=enabled.

Use ~/matir/staging or ~/matir/production. Store runtime.env and migration.env there with mode 600. Only migration.env contains DATABASE_URL_MIGRATE. Set IMAGE_PREFIX to ghcr.io/oywon/matir_hut, use an external REDIS_URL shared across slots, and configure ENV and PUBLIC_BASE_URL. Start with a maintenance response in upstream.caddy and import it into the HTTPS site. Give Caddy read access to this file and the deploy user permission to reload Caddy. Inner web containers use loopback ports 18081 and 18082. Apply HSTS at the outer proxy.

Automatic rollback keeps the old slot available during smoke tests, restores its upstream and worker on failure and drains it for 30 seconds after success. First deploy restores the maintenance response on failure. For manual recovery check compatibility with the current Alembic head first. Never run an older migrator against a newer schema.

## Smoke and recovery

Verify the exact deployed SHA. GET /api/v1/health must return 200 with alive and GET /api/v1/ready must return 200 with ready. Verify a deep link, static caching, worker heartbeat, MCP health and the latest migration head. Record timestamps and request IDs without credentials or personal data. Investigate dependency failures using the redacted readiness log. Never substitute demo data for failed connections.

For a failed preview restore the previous verified deployment for the same branch and check both endpoints. For containers redeploy the last healthy SHA with the existing schema. Leave expanded columns and tables intact and fix migrations forward. Keep release logs, alert the operator and suspend further promotion until the smoke tests pass.
