"""Cấu hình đọc từ biến môi trường hoặc file ai-service/.env.

Trong Docker, biến được nạp qua `env_file` của docker-compose; file .env có thể không tồn tại.
"""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Khoá dùng chung với backend. Bắt buộc: thiếu thì service không khởi động.
    ai_internal_key: str

    # Model chính (Gemini qua API tương thích OpenAI)
    ai_api_key: str = ""
    ai_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model_text: str = "gemini-3.5-flash-lite"
    ai_model_vision: str = "gemini-3.5-flash-lite"
    # Gemini 3.x "suy nghĩ" trước khi trả lời; "minimal" giữ độ trễ ~1 giây. Để trống thì không gửi.
    ai_reasoning_effort: str = "minimal"

    # Embedding. Để trống base URL/key thì dùng chung Gemini ở trên.
    # Đổi model phải chạy lại scripts/build_index.py
    ai_embedding_base_url: str = ""
    ai_embedding_api_key: str = ""
    ai_model_embedding: str = "gemini-embedding-001"

    # Dự phòng, không bắt buộc
    fallback_ai_api_key: str = ""
    fallback_ai_base_url: str = ""
    fallback_ai_model: str = ""
    # Dự phòng là Gemini khác thì đặt "minimal"; Ollama thì để trống.
    fallback_ai_reasoning_effort: str = ""

    # Backend cắt ở 4 giây. Mỗi lời gọi model tối đa 3 giây, cả request tối đa 3,6 giây.
    llm_call_timeout_seconds: float = 3.0
    request_budget_seconds: float = 3.6
    # Còn ít hơn ngần này thì không thử thêm lần nào nữa.
    min_attempt_seconds: float = 0.5

    @property
    def has_fallback(self) -> bool:
        return bool(self.fallback_ai_base_url and self.fallback_ai_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
