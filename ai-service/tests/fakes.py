"""Client giả thay cho AsyncOpenAI: không gọi mạng, đếm số lần gọi."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from app.config import Settings
from app.llm import LLMClient, Provider

TEST_KEY = "test-internal-key"


def make_settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "ai_internal_key": TEST_KEY,
        "ai_api_key": "fake",
        "ai_api_key1": "",  # config.py nạp .env bằng load_dotenv: không để key thật lọt vào test
        "fallback_ai_base_url": "",
        "fallback_ai_model": "",
        # Cố định cache, không phụ thuộc CACHE_* trong .env thật
        "cache_enabled": True,
        "cache_ttl_seconds": 86_400,
        "cache_max_items": 500,
    }
    values.update(overrides)
    # _env_file=None: test không đọc ai-service/.env thật
    return Settings(_env_file=None, **values)  # type: ignore[call-arg]


class FakeChat:
    """Mỗi phần tử trong `outputs` là chuỗi trả về, hoặc Exception để ném ra."""

    def __init__(self, outputs: list[str | Exception]):
        self._outputs = list(outputs)
        self.calls: list[dict[str, Any]] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    async def _create(self, **kwargs: Any):
        self.calls.append(kwargs)
        if not self._outputs:
            raise AssertionError("FakeChat called more times than expected")
        out = self._outputs.pop(0)
        if isinstance(out, Exception):
            raise out
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=out))])


class FakeEmbedder:
    def __init__(self, vectors: list[list[float]] | Exception):
        self._vectors = vectors
        self.calls: list[dict[str, Any]] = []
        self.embeddings = SimpleNamespace(create=self._create)

    async def _create(self, **kwargs: Any):
        self.calls.append(kwargs)
        if isinstance(self._vectors, Exception):
            raise self._vectors
        return SimpleNamespace(data=[SimpleNamespace(embedding=v) for v in self._vectors])


def make_llm(
    primary: FakeChat,
    *,
    primary1: FakeChat | None = None,
    fallback: FakeChat | None = None,
    embedder: FakeEmbedder | None = None,
    embedder1: FakeEmbedder | None = None,
    settings: Settings | None = None,
    clock=None,
) -> LLMClient:
    kwargs: dict[str, Any] = {}
    if clock is not None:
        kwargs["clock"] = clock
    return LLMClient(
        settings or make_settings(),
        primary=Provider("primary", primary, "fake-text"),
        primary1=Provider("primary1", primary1, "fake-text-1") if primary1 else None,
        vision1=Provider("vision1", primary1, "fake-vision-1") if primary1 else None,
        fallback=Provider("fallback", fallback, "fake-fallback") if fallback else None,
        vision=Provider("vision", primary, "fake-vision"),
        embedder=Provider("embedding", embedder or FakeEmbedder([[1.0, 0.0]]), "fake-embed"),
        embedder1=Provider("embedding1", embedder1, "fake-embed-1") if embedder1 else None,
        **kwargs,
    )
