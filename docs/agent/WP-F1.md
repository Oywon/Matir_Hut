# Platform verification

G1 passed on 2026-12-21 for the protected Git preview of develop at 7565ed0484f2ba4f739bd35a840815432ca4153b from #32. Reviewed the deployment runbook and environment template. The Vercel deployment listing filtered by that commit returned Ready for [this preview](https://swachchhohat-ms70xr8mn-oywons-projects.vercel.app). Authenticated HTTPS probes around 09:04 Asia/Dhaka returned the following results.

| Path | HTTP | Body | TLS verification result |
|---|---|---|---|
| /api/v1/health | 200 | {"status":"alive"} | 0 |
| /api/v1/ready | 200 | {"status":"ready"} | 0 |

The CLI created a temporary automation bypass for these probes. That exact secret was revoked and its removal verified. This evidence covers only the earlier platform commit. The account branch requires a separate migration, secret provisioning and deployment.

The [first configured Git deployment](https://vercel.com/oywons-projects/swachchhohat/9QakTJ6ZH17eXfRTkxvfpmQQ9Vi7) from a513efa returned health 200 and readiness 503 at the database stage. The Neon database was at 78b4f0c963ea, mh_app could neither update nor delete audit rows, and Redis returned PONG. The migration client needed explicit CA roots. Use the bundled public CA list on the serverless runtime for verified TLS and retain operator-defined roots. No certificate checks are disabled.

- The API checks database connectivity, Alembic heads, Redis and private object storage in hosted environments. Vercel deployments require PostgreSQL even if ENV is missing. Standalone development checks configured services and can enforce schema checks with CHECK_MIGRATIONS=1.
- The local legacy backend Compose smoke job uses development settings and checks the actual migrated PostgreSQL database. A full deployment requires Redis and storage too.
- S3 keeps its existing signed download links. Private Vercel Blob preview downloads require a fresh authenticated request and an integrity check. Tests use controlled storage doubles. Use only disposable test files on previews.
- The root environment template includes planned features. No provider activation, real user data or production readiness is implied.
