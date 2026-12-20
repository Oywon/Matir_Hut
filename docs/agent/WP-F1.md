# Platform verification

G1 remains open until the deploy runbook, HTTPS deployment from develop and green readiness are verified together. A Vercel build, login redirect or local result alone cannot pass G1.

The [first configured Git deployment](https://vercel.com/oywons-projects/swachchhohat/9QakTJ6ZH17eXfRTkxvfpmQQ9Vi7) from a513efa returned health 200 and readiness 503 at the database stage. The Neon database was at 78b4f0c963ea, mh_app could neither update nor delete audit rows, and Redis returned PONG. The migration client needed explicit CA roots. Use the bundled public CA list on the serverless runtime for verified TLS and retain operator-defined roots. No certificate checks are disabled.

- The API checks database connectivity, Alembic heads, Redis and private object storage in hosted environments. Vercel deployments require PostgreSQL even if ENV is missing. Standalone development checks configured services and can enforce schema checks with CHECK_MIGRATIONS=1.
- The local legacy backend Compose smoke job uses development settings and checks the actual migrated PostgreSQL database. A full deployment requires Redis and storage too.
- S3 keeps its existing signed download links. Private Vercel Blob preview downloads require a fresh authenticated request and an integrity check. Tests use controlled storage doubles. Use only disposable test files on previews.
- The root environment template includes planned features. No provider activation, real user data or production readiness is implied.
