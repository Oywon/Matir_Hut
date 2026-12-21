from http import HTTPStatus

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

CODES = {
    400: "BAD_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED", 409: "CONFLICT", 413: "TOO_LARGE", 415: "UNSUPPORTED_MEDIA",
    422: "VALIDATION_ERROR", 429: "RATE_LIMITED", 500: "INTERNAL_ERROR", 503: "UNAVAILABLE",
}


class Problem(HTTPException):
    def __init__(self, status: int, code: str):
        super().__init__(status)
        self.code = code


def voice_denied():
    return Problem(403, "VOICE_NOT_ALLOWED")


def message_key(code: str) -> str:
    return "errors." + ("validation" if code == "VALIDATION_ERROR" else code.lower())


def problem(request: Request, status: int, *, code=None, detail=None, headers=None, errors=None):
    code = code or CODES.get(status, "REQUEST_FAILED")
    title = HTTPStatus(status).phrase if status in HTTPStatus._value2member_map_ else "Request failed"
    return JSONResponse({
        "type": f"/problems/{code.lower().replace('_', '-')}",
        "title": title, "status": status, "code": code, "message_key": message_key(code),
        "detail": detail or title, "request_id": request.state.request_id, "errors": errors or [],
    }, status_code=status, headers=headers, media_type="application/problem+json")


async def http_error(request: Request, exc: HTTPException):
    return problem(request, exc.status_code, code=getattr(exc, "code", None),
                   detail=exc.detail if exc.status_code < 500 and isinstance(exc.detail, str) else None,
                   headers=exc.headers)


async def invalid_input(request: Request, exc: RequestValidationError):
    errors = [{"field": ".".join(map(str, e["loc"][1:])), "message_key": "errors.validation"}
              for e in exc.errors()]
    return problem(request, 422, errors=errors)
