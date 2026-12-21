"""Local-only demonstration. All database files live in a disposable directory."""

import hashlib
import os
import secrets
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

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
    from app import accounts, api
    from app.core.db import engine, get_db
    from app.identity import lookup
    from app.main import app
    from app.schemas import AuthResponse, LoginRequest, RegisterRequest
    from app.seed import seed
    from fastapi import Depends, HTTPException, Request, Response
    from fastapi.responses import HTMLResponse
    from fastapi.staticfiles import StaticFiles
    from pydantic import BaseModel, ConfigDict, Field
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    from starlette.middleware.gzip import GZipMiddleware

    command.upgrade(Config("alembic.ini"), "head")
    app.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=5)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])

    # Only this loopback server owns the disposable database and the demo route.
    # Use a separate credential from the seeded staff accounts.
    showcase_secret = secrets.token_urlsafe(32)

    class ShowcaseUser(BaseModel):
        model_config = ConfigDict(extra="forbid")
        username: str = Field(min_length=1, max_length=40)
        password: str = Field(max_length=128)
        role: Literal["farmer", "buyer", "consumer"] | None = None
        language: Literal["bn", "en"] = "bn"

    @app.post("/api/v1/auth/showcase", response_model=AuthResponse, include_in_schema=False)
    def showcase(payload: ShowcaseUser, request: Request, response: Response, db=Depends(get_db)):
        if not accounts.browser_request(request):
            raise HTTPException(403)
        username = payload.username.strip()
        if not username or payload.password != "123456":
            raise HTTPException(401)
        alias = hashlib.sha256(username.casefold().encode()).hexdigest()[:32] + "@showcase.invalid"
        existing = lookup(db, alias)
        if existing:
            if payload.role and payload.role != existing.role:
                raise HTTPException(409)
            credentials = LoginRequest(phone=alias, password=showcase_secret)
            return api.login(credentials, request, response, db)
        registration = RegisterRequest(
            name="Farmer Demo" if username == "123456" and not payload.role else username + " · Demo",
            phone=alias, password=showcase_secret, role=payload.role or "farmer", language=payload.language,
        )
        return api.register(registration, request, response, db)

    def index():
        shell = (DIST / "index.html").read_text(encoding="utf-8").replace(
            "</head>", '<meta name="local-showcase" content="enabled"></head>'
        )
        return HTMLResponse(shell, headers={"Cache-Control": "no-store"})

    for route in (
        "/",
        "/index.html",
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
        app.add_api_route(route, index, include_in_schema=False)
    app.mount("/", StaticFiles(directory=DIST), name="local-assets")
    try:
        seed()
        print(f"Local demo at {origin}  |  Temporary data only. Use fictional details.")
        print(f"Quick sign-in: {origin}/login  |  Username: 123456  |  Password: 123456", flush=True)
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
