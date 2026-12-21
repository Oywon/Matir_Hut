"""Local-only demonstration. All database files live in a disposable directory."""

import os
import secrets
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
PORT = 4187


def run(folder):
    origin = f"http://127.0.0.1:{PORT}"
    os.chdir(ROOT / "backend")
    sys.path.insert(0, str(ROOT / "backend"))
    os.environ.update(
        ENV="dev",
        APP_ENV="development",
        DEMO_MODE="true",
        OTP_OUTBOX="false",
        FEATURE_SMS="false",
        FEATURE_COMMUNITY="true",
        SMS_PROVIDER="webhook",
        EMAIL_PROVIDER="webhook",
        BUYER_APPROVAL_REQUIRED="false",
        SECRET_KEY=secrets.token_urlsafe(48),
        DEMO_PASSWORD=secrets.token_urlsafe(15),
        FIELD_ENCRYPTION_KEY=secrets.token_urlsafe(48),
        PEPPER_KEY=secrets.token_urlsafe(48),
        DATABASE_URL="sqlite:///" + (Path(folder) / "local.db").as_posix(),
        CORS_ORIGINS=origin,
        PUBLIC_BASE_URL=origin,
        CHECK_MIGRATIONS="1",
        SMS_WEBHOOK_URL="",
        EMAIL_WEBHOOK_URL="",
        N8N_WEBHOOK_URL="",
        STORAGE_PROVIDER="",
        REDIS_URL="",
        MCP_DATABASE_URL="",
    )
    for name in list(os.environ):
        if name.startswith(("VERCEL", "EVIDENCE_S3_", "BLOB_", "S3_", "OLLAMA_")):
            os.environ.pop(name)

    import uvicorn
    from alembic import command
    from alembic.config import Config
    from app.core.db import engine
    from app.main import app
    from app.seed import seed
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    from starlette.middleware.gzip import GZipMiddleware

    command.upgrade(Config("alembic.ini"), "head")
    app.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=5)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])
    for route in (
        "/",
        "/app",
        "/market",
        "/register",
        "/login",
        "/community",
        "/process",
        "/terms",
        "/privacy",
        "/content-policy",
        "/takedown-and-appeal",
    ):
        app.add_api_route(route, lambda: FileResponse(DIST / "index.html"), include_in_schema=False)
    app.mount("/", StaticFiles(directory=DIST), name="local-assets")
    try:
        seed()
        print(f"Local demo at {origin}  |  Temporary data only. Use fictional details.")
        print("Sample roles in order: farmer, buyer, moderator, authority, admin.")
        print(
            "SMS is off. Demo buyers are pre-approved. Stop with Ctrl+C to discard this session.", flush=True
        )
        uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)
    finally:
        engine.dispose()


if __name__ == "__main__":
    if not (DIST / "index.html").exists():
        raise SystemExit("Run npm run build before launching.")
    with TemporaryDirectory(prefix="matir-demo-") as folder:
        run(folder)
