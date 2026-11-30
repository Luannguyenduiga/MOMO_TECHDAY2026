"""Cấu hình đọc từ biến môi trường hoặc file ai-service/.env.

Trong Docker, biến được nạp qua `env_file` của docker-compose; file .env có thể không tồn tại.
"""

from functools import lru_cache
from pathlib import Path

from typing import Any

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )
    # Bắt buộc, kiểm lúc khởi động (validate_required): thiếu thì dừng ngay, không chạy với khoá mặc định
    ai_internal_key: str = ""
    ai_api_key: str = ""
    ai_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model_text: str = "gemini-3.5-flash-lite"
    ai_model_vision: str = "gemini-3.5-flash-lite"
    ai_api_key1: str = ""
    ai_base_url1: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model_text1: str = "gemini-3.5-flash-lite"
    ai_model_vision1: str = "gemini-3.5-flash-lite"
    # Gemini 3.x "suy nghĩ" trước khi trả lời; "minimal" giữ độ trễ ~1 giây. Để trống thì không gửi.
    ai_reasoning_effort: str = "minimal"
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
    ai_embedding_base_url: str = ""
    ai_embedding_api_key: str = ""
    ai_model_embedding: str = "gemini-embedding-001"

    # Dự phòng, không bắt buộc
    fallback_ai_api_key: str = ""
    fallback_ai_base_url: str = ""
    fallback_ai_model: str = ""
    fallback_ai_reasoning_effort: str = ""

    # RAG: điểm tối thiểu để gắn thủ đoạn. Hai cách tìm có thang điểm khác nhau nên ngưỡng riêng.
    # Embedding (cosine gemini-embedding-001): câu bình thường vẫn đạt 0,59–0,70, câu lừa đảo đúng ≥ 0,75
    # (đo 30/11 trên 43 câu lừa đảo + 12 câu bình thường, scripts/eval_rag.py).
    rag_match_min_score: float = 0.55
    rag_embed_match_min_score: float = 0.72
    # Chat chỉ tìm khi câu hỏi đã nói về lừa đảo nên chấp nhận khớp lỏng hơn
    rag_chat_min_score: float = 0.33
    rag_embed_chat_min_score: float = 0.65
    # Embedding trong một request tối đa ngần này giây
    rag_embed_timeout_seconds: float = 0.8

    # Cache settings
    cache_ttl_seconds: int = 86400  # 1 ngày
    cache_max_items: int = 500
    cache_enabled: bool = True

    @model_validator(mode="before")
    @classmethod
    def _blank_means_default(cls, data: Any) -> Any:
        """Biến để trống (`AI_MODEL_TEXT=`) thì dùng giá trị mặc định, như khi không đặt biến."""
        if isinstance(data, dict):
            return {k: v for k, v in data.items() if not (isinstance(v, str) and not v.strip())}
        return data

    def rag_min_score(self, via: str, *, chat: bool = False) -> float:
        if via == "embedding":
            return self.rag_embed_chat_min_score if chat else self.rag_embed_match_min_score
        return self.rag_chat_min_score if chat else self.rag_match_min_score

    def validate_required(self) -> None:
        """Gọi lúc khởi động: thiếu biến bắt buộc thì báo rõ ngay, thay vì chạy rồi mới lỗi khi gọi model."""
        missing = [name for name in ("AI_INTERNAL_KEY", "AI_API_KEY") if not getattr(self, name.lower()).strip()]
        if missing:
            # Không dấu: console Windows (cp1252) in được, không lỗi mã hoá khi báo lỗi khởi động
            raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")

    @property
    def has_fallback(self) -> bool:
        return bool(self.fallback_ai_base_url and self.fallback_ai_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
