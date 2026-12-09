from contextlib import asynccontextmanager
import logging
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect

from app.api import router
from app.core.config import settings
from app.core.db import engine

request_logger = logging.getLogger("app.request")
request_logger.setLevel(logging.INFO)


def _check_local_schema() -> None:
    """Fail loudly when a local database has no schema yet.

    In production the schema is owned by Alembic and this check is skipped.
    Locally, a missing table otherwise surfaces as an opaque
    "no such table: users" error on the first signup.
    """
    if settings.app_env == "production":
        return
    if not engine.dialect.has_table(engine.connect(), "users"):
        raise RuntimeError(
            "The local database has no schema. Run 'python -m app.setup_local' "
            "from the backend directory to create it, seed demo data, and "
            "print the demo passwords."
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _check_local_schema()
    yield


app = FastAPI(
    title="SwachchhoHat API",
    description=(
        "Bangla-first agricultural market transparency API. "
        "Amounts are BDT per kilogram unless noted. Synthetic demo inputs are explicitly labeled. "
        "Price guidance is explanatory, Radar flags require human review, and public summaries are coarsened."
    ),
    version="0.1.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def request_observability(request, call_next):
    request_id = uuid4().hex
    started = perf_counter()
    try:
        response = await call_next(request)
    except Exception as exc:
        request_logger.error(
            "request_failed request_id=%s method=%s path=%s error_type=%s",
            request_id,
            request.method,
            request.url.path,
            type(exc).__name__,
        )
        raise
    duration_ms = (perf_counter() - started) * 1000
    response.headers["X-Request-ID"] = request_id
    request_logger.info(
        "request_completed request_id=%s method=%s path=%s status=%s duration_ms=%.2f",
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


app.include_router(router, prefix="/api/v1")

