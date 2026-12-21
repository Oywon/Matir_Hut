import json
import logging
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from time import perf_counter
from uuid import uuid4

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from starlette.exceptions import HTTPException

from app.api import router
from app.community import enabled, share
from app.community import router as community_routes
from app.core.config import settings
from app.core.errors import http_error, invalid_input, problem, voice_denied
from app.core.provenance import check_production_data
from app.progress import router as progress_routes

request_logger = logging.getLogger("app.request")
request_logger.setLevel(logging.INFO)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    check_production_data()
    yield


app = FastAPI(
    title=f"{settings.brand_name_en} API",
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
app.add_exception_handler(HTTPException, http_error)
app.add_exception_handler(RequestValidationError, invalid_input)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Idempotency-Key",
        "X-Request-ID",
        "X-Input-Mode",
        "X-Requested-With",
        "X-Offline-Queue",
    ],
    expose_headers=["X-Request-ID", "Retry-After"],
)


@app.middleware("http")
async def request_observability(request, call_next):
    supplied = request.headers.get("X-Request-ID", "")
    valid = re.fullmatch(r"[A-Za-z0-9_-]{1,64}", supplied) and not re.search(r"\d{7}", supplied)
    request.state.request_id = supplied if valid else uuid4().hex
    started = perf_counter()
    try:
        if (
            request.headers.get("x-input-mode", "").lower() == "voice"
            and request.method != "GET"
            and not (request.method == "POST" and request.url.path == "/api/v1/sales")
        ):
            response = await http_error(request, voice_denied())
        else:
            response = await call_next(request)
    except Exception:
        response = problem(request, 500)
    if request.headers.get("Authorization") or request.url.path.startswith("/api/v1/auth/"):
        response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if "/share/blog/" in request.url.path:
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["X-Request-ID"] = request.state.request_id
    level = logging.ERROR if response.status_code >= 500 else logging.INFO
    request_logger.log(
        level,
        json.dumps(
            {
                "event": "request_completed",
                "ts": datetime.now(timezone.utc).isoformat(),
                "level": logging.getLevelName(level),
                "request_id": request.state.request_id,
                "user_pseudonym": None,
                "role": getattr(request.state, "role", None),
                "method": request.method,
                "route": getattr(request.scope.get("route"), "path", "unmatched"),
                "status": response.status_code,
                "latency_ms": round((perf_counter() - started) * 1000, 2),
            }
        ),
    )
    return response


app.include_router(router, prefix="/api/v1")
app.include_router(community_routes, prefix="/api/v1")
app.include_router(progress_routes, prefix="/api/v1")

app.add_api_route(
    "/share/blog/{pid}",
    share,
    methods=["GET"],
    response_class=HTMLResponse,
    dependencies=[Depends(enabled)],
    include_in_schema=False,
)


# Aliases share their handlers, but only the new endpoints mandate retry keys.
_default_schema = app.openapi


def openapi_contract():
    schema = _default_schema()
    if "ProblemDetails" in schema["components"]["schemas"]:
        return schema
    schema["components"]["schemas"]["ProblemDetails"] = {
        "type": "object",
        "required": ["type", "title", "status", "code", "message_key", "detail", "request_id", "errors"],
        "properties": {
            **{
                field: {"type": "string"}
                for field in ("type", "title", "code", "message_key", "detail", "request_id")
            },
            "status": {"type": "integer"},
            "errors": {
                "type": "array",
                "items": {"type": "object", "additionalProperties": {"type": "string"}},
            },
        },
    }
    for path, methods in schema["paths"].items():
        for operation in methods.values():
            for param in operation.get("parameters", []):
                if param["name"].lower() == "idempotency-key" and path.startswith(
                    ("/api/v1/sales", "/api/v1/lots/", "/api/v1/posts")
                ):
                    param.update(required=True, schema={"type": "string", "format": "uuid"})
            responses = operation["responses"]
            for status in ["default", *[key for key in responses if key.startswith(("4", "5"))]]:
                responses[status] = {
                    "description": "Request error",
                    "content": {
                        "application/problem+json": {
                            "schema": {"$ref": "#/components/schemas/ProblemDetails"}
                        }
                    },
                }
    return schema


app.openapi = openapi_contract
