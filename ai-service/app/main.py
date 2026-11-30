"""Khởi tạo FastAPI, kiểm X-Internal-Key, đổi LLMError thành HTTP 502."""

import hmac
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.config import Settings, get_settings
from app.llm import LLMClient, LLMError
from app.rag.search import ScamIndex
from app.cache import MemoryTTLCache
from app.routers import ai as ai_router
from app.routers import rag as rag_router
from app.schemas import HealthResponse

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

# Không cần internal key: kiểm sống và tài liệu Swagger (service không mở ra internet).
PUBLIC_PATHS = {"/health", "/docs", "/openapi.json", "/docs/oauth2-redirect"}


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


def create_app(
    settings: Settings | None = None,
    llm: LLMClient | None = None,
    rag: ScamIndex | None = None,
    cache: MemoryTTLCache | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    settings.validate_required()
    app = FastAPI(title="Khoan Da AI service", version="0.1.0")
    app.state.settings = settings
    app.state.llm = llm or LLMClient(settings)
    app.state.cache = cache or MemoryTTLCache(settings)  # Cache in-memory với TTL và giới hạn số lượng items
    # Nạp kho thủ đoạn + embedding một lần lúc khởi động
    app.state.rag = rag or ScamIndex.load(settings.ai_model_embedding)

    expected_key = settings.ai_internal_key.encode()

    @app.middleware("http")
    async def check_internal_key(request: Request, call_next):
        if request.url.path not in PUBLIC_PATHS:
            provided = request.headers.get("x-internal-key", "").encode()
            if not provided or not hmac.compare_digest(provided, expected_key):
                return _error(401, "UNAUTHORIZED", "Missing or invalid X-Internal-Key")
        return await call_next(request)

    @app.exception_handler(LLMError)
    async def llm_error_handler(_: Request, exc: LLMError):
        # Không đưa chi tiết lỗi model ra ngoài; backend chỉ cần biết để dùng dự phòng.
        logging.getLogger("app").warning("AI unavailable: %s", exc)
        return _error(502, "AI_UNAVAILABLE", "AI service could not produce a valid answer")

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_: Request, exc: RequestValidationError):
        return _error(400, "VALIDATION_ERROR", str(exc.errors()[:3]))

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse()

    app.include_router(rag_router.router)
    app.include_router(ai_router.router)

    return app


def __getattr__(name: str):
    # `uvicorn app.main:app` tạo app lúc cần, để import module trong test không đòi .env
    if name == "app":
        globals()["app"] = create_app()
        return globals()["app"]
    raise AttributeError(name)
