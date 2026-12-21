from contextlib import asynccontextmanager
import logging
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import router
from app.dashboard import router as dashboard_router
from app.core.config import settings
from app.radar.routes import router as radar_router
from app.radar.passport import router as passport_router
from app.radar.simulation import router as simulation_router

request_logger = logging.getLogger("app.request")
request_logger.setLevel(logging.INFO)

@asynccontextmanager
async def lifespan(_app: FastAPI):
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
app.include_router(dashboard_router, prefix="/api/v1")
app.include_router(radar_router, prefix="/api/v1")
app.include_router(passport_router, prefix="/api/v1")
app.include_router(simulation_router, prefix="/api/v1")

