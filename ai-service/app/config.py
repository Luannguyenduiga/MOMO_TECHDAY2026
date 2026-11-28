"""Cấu hình đọc từ biến môi trường hoặc file ai-service/.env.

Trong Docker, biến được nạp qua `env_file` của docker-compose; file .env có thể không tồn tại.
"""

from functools import lru_cache
from pathlib import Path
from dotenv import load_dotenv
import os
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(SERVICE_DIR / ".env") # load .env file if it exists

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )
    # Internal API key
    ai_internal_key: str = os.getenv("AI_INTERNAL_API_KEY") or "internal-key"
    ai_api_key: str = os.getenv("AI_API_KEY")
    ai_base_url: str = os.getenv("AI_BASE_URL") or "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model_text: str = os.getenv("AI_MODEL_TEXT") or "gemini-3.5-flash-lite"
    ai_model_vision: str = os.getenv("AI_MODEL_VISION") or "gemini-3.5-flash-lite"
    ai_api_key1: str = os.getenv("AI_API_KEY1") or ""
    ai_base_url1: str = os.getenv("AI_BASE_URL1") or "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model_text1: str = os.getenv("AI_MODEL_TEXT1") or "gemini-3.5-flash-lite"
    ai_model_vision1: str = os.getenv("AI_MODEL_VISION1") or "gemini-3.5-flash-lite"
    # Gemini 3.x "suy nghĩ" trước khi trả lời; "minimal" giữ độ trễ ~1 giây. Để trống thì không gửi.
    ai_reasoning_effort: str = os.getenv("AI_REASONING_EFFORT") or "minimal"
    # Backend cắt ở 4 giây. Mỗi lời gọi model tối đa 3 giây, cả request tối đa 3,6 giây.
    llm_call_timeout_seconds: float = 3.0
    request_budget_seconds: float = 3.6
    # Có key thứ hai (AI_API_KEY1) thì key chính chờ tối đa ngần này, để key sau còn ~1,6 giây.
    primary_call_timeout_seconds: float = 2.0
    # Ollama (chỉ classify) có thời gian riêng: khoanda-classify lô ≤ 5 giao dịch mất vài giây.
    # Backend phải chờ classify lâu hơn tổng này thì Ollama mới có tác dụng.
    local_call_timeout_seconds: float = 10.0
    # Còn ít hơn ngần này thì không thử thêm lần nào nữa.
    min_attempt_seconds: float = 0.5

    # Embedding. Để trống base URL/key thì dùng chung Gemini ở trên.
    # Đổi model phải chạy lại scripts/build_index.py
    ai_embedding_base_url: str = os.getenv("AI_EMBEDDING_BASE_URL") or ""
    ai_embedding_api_key: str = os.getenv("AI_EMBEDDING_API_KEY") or ""
    ai_model_embedding: str = os.getenv("AI_MODEL_EMBEDDING") or "gemini-embedding-001"

    # Dự phòng, không bắt buộc
    fallback_ai_api_key: str = os.getenv("FALLBACK_AI_API_KEY") or ""
    fallback_ai_base_url: str = os.getenv("FALLBACK_AI_BASE_URL") or ""
    fallback_ai_model: str = os.getenv("FALLBACK_AI_MODEL") or ""
    fallback_ai_reasoning_effort: str = os.getenv("FALLBACK_AI_REASONING_EFFORT") or ""

    # RAG: điểm tối thiểu để explain-risk gắn scamMatch; embedding trong một request tối đa ngần này giây
    rag_match_min_score: float = 0.55
    rag_embed_timeout_seconds: float = 0.8

    # Cache settings
    cache_ttl_seconds: int = int(os.getenv("CACHE_TTL_SECONDS", 86400))  # 1 ngày
    cache_max_items: int = int(os.getenv("CACHE_MAX_ITEMS", 500))
    cache_enabled: bool = os.getenv("CACHE_ENABLED", "true").lower() == "true"

    @property
    def has_fallback(self) -> bool:
        return bool(self.fallback_ai_base_url and self.fallback_ai_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
