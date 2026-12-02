"""Client gọi model qua API tương thích OpenAI (Gemini chính, Ollama dự phòng).

Quy tắc (xem ai-service/docs_ai/KE_HOACH_AI_2_NGAY.md):
- Mỗi lời gọi model tối đa `llm_call_timeout_seconds`, cả request tối đa `request_budget_seconds`.
- Thứ tự: Gemini key chính → Gemini key thứ hai (`AI_API_KEY1`) → Ollama (chỉ endpoint cho phép, vd. classify).
- Model lỗi hoặc quá hạn thì chuyển sang model kế tiếp nếu còn thời gian.
- Đầu ra sai định dạng (JSON hỏng, sai schema, hoặc `validate` từ chối) thì sinh lại đúng 1 lần,
  vẫn sai thì ném LLMError để API trả 502 (không đổi model: key thứ hai cùng model, sai y vậy).
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Any, Callable, TypeVar

import numpy as np
from openai import AsyncOpenAI
from pydantic import BaseModel, ValidationError

from app.config import Settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

MAX_FORMAT_ATTEMPTS = 2  # lần đầu + sinh lại 1 lần


class LLMError(Exception):
    """Model lỗi, hết giờ hoặc trả sai định dạng hai lần. API đổi thành HTTP 502."""


class OutputRejected(ValueError):
    """Hàm `validate` ném lỗi này khi đầu ra đúng schema nhưng sai nội dung (vd. con số tự tạo)."""


@dataclass
class Provider:
    name: str
    client: Any  # AsyncOpenAI hoặc đối tượng giả trong test
    model: str
    reasoning_effort: str | None = None  # chỉ gửi cho Gemini; Ollama không cần


_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL)


def parse_json_output(raw: str | None, schema: type[T], *, text_field: str | None = None) -> T:
    """Đọc JSON từ câu trả lời của model, chấp nhận cả khi bị bọc trong ```json ... ```.

    `text_field`: câu trả lời là chữ thường (không bắt đầu bằng `{`) thì dùng nguyên chữ đó cho trường này.
    """
    if not raw or not raw.strip():
        raise ValueError("empty output")
    text = raw.strip()
    match = _FENCE_RE.match(text)
    if match:
        text = match.group(1)
    if text_field and not text.startswith(("{", "[")):
        return schema.model_validate({text_field: text})
    return schema.model_validate(json.loads(text))


def _schema_instruction(schema: type[BaseModel]) -> str:
    return (
        "Chỉ trả về MỘT đối tượng JSON hợp lệ, không kèm chữ nào khác, theo JSON Schema sau:\n"
        + json.dumps(schema.model_json_schema(), ensure_ascii=False)
    )


class LLMClient:
    def __init__(
        self,
        settings: Settings,
        *,
        primary: Provider | None = None,
        primary1: Provider | None = None,
        fallback: Provider | None = None,
        vision: Provider | None = None,
        vision1: Provider | None = None,
        embedder: Provider | None = None,
        embedder1: Provider | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.settings = settings
        self._clock = clock
        self.primary = primary or Provider(
            "primary",
            AsyncOpenAI(api_key=settings.ai_api_key or "missing", base_url=settings.ai_base_url, max_retries=0),
            settings.ai_model_text,
            settings.ai_reasoning_effort or None,
        )
        # Gemini key thứ hai (AI_API_KEY1): dùng khi key chính lỗi, hết quota hoặc trả sai định dạng
        client1 = None
        if (primary1 is None or vision1 is None) and settings.ai_api_key1:
            client1 = AsyncOpenAI(api_key=settings.ai_api_key1, base_url=settings.ai_base_url1, max_retries=0)
        if primary1 is None and client1 is not None:
            primary1 = Provider("primary1", client1, settings.ai_model_text1, settings.ai_reasoning_effort or None)
        if vision1 is None and client1 is not None:
            vision1 = Provider("vision1", client1, settings.ai_model_vision1, settings.ai_reasoning_effort or None)
        self.primary1 = primary1
        self.vision1 = vision1
        # Model trên máy (Ollama): chỉ dùng khi endpoint truyền allow_local=True (hiện chỉ classify)
        if fallback is None and settings.has_fallback:
            fallback = Provider(
                "fallback",
                AsyncOpenAI(
                    api_key=settings.fallback_ai_api_key or "ollama",
                    base_url=settings.fallback_ai_base_url,
                    max_retries=0,
                ),
                settings.fallback_ai_model,
                settings.fallback_ai_reasoning_effort or None,
            )
        self.fallback = fallback
        self.vision = vision or Provider(
            "vision", self.primary.client, settings.ai_model_vision, settings.ai_reasoning_effort or None
        )
        self.embedder = embedder or Provider(
            "embedding",
            AsyncOpenAI(
                api_key=(settings.ai_embedding_api_key if settings.ai_embedding_base_url else settings.ai_api_key)
                or "missing",
                base_url=settings.ai_embedding_base_url or settings.ai_base_url,
                max_retries=0,
            ),
            settings.ai_model_embedding,
        )
        # Embedding dùng chung Gemini (không có AI_EMBEDDING_BASE_URL) thì key thứ hai cũng thay được
        if embedder1 is None and client1 is not None and not settings.ai_embedding_base_url:
            embedder1 = Provider("embedding1", client1, settings.ai_model_embedding)
        self.embedder1 = embedder1

    # ---------- Chat có cấu trúc ----------

    async def chat_json(
        self,
        messages: list[dict[str, Any]],
        schema: type[T],
        *,
        max_tokens: int = 300,
        temperature: float = 0.2,
        use_vision: bool = False,
        validate: Callable[[T], None] | None = None,
        budget: float | None = None,
        allow_local: bool = False,
        text_field: str | None = None,
    ) -> T:
        """Gọi model, trả về đối tượng `schema` đã kiểm.

        Thứ tự: Gemini key chính → Gemini key thứ hai → Ollama (chỉ khi `allow_local=True`, không dùng cho ảnh).
        Chỉ chuyển model khi lời gọi lỗi (timeout, 429, 5xx, mất mạng).
        `validate(result)` ném OutputRejected nếu nội dung không chấp nhận được; khi đó sinh lại 1 lần,
        vẫn sai thì ném LLMError, không thử model khác.
        `budget`: số giây còn lại của request (khi đã tiêu một phần cho RAG); mặc định cả ngân sách.
        `text_field`: model trả chữ thường thay vì JSON thì nhận chữ đó làm trường này (vd. chat → "reply");
        vẫn qua `validate` như bình thường.
        Gemini dùng chung `budget`; Ollama có thời gian riêng `local_call_timeout_seconds`.
        """
        if budget is None:
            budget = self.settings.request_budget_seconds
        deadline = self._clock() + min(budget, self.settings.request_budget_seconds)
        # Gộp chỉ dẫn schema vào system prompt có sẵn: chỉ một tin system cho mọi provider
        instruction = _schema_instruction(schema)
        if messages and messages[0].get("role") == "system" and isinstance(messages[0].get("content"), str):
            full_messages = [
                {"role": "system", "content": f"{messages[0]['content']}\n\n{instruction}"},
                *messages[1:],
            ]
        else:
            full_messages = [{"role": "system", "content": instruction}, *messages]

        cloud = [self.vision, self.vision1] if use_vision else [self.primary, self.primary1]
        cloud = [p for p in cloud if p is not None]
        local = self.fallback if allow_local and not use_vision else None

        last_error = "no provider"
        for i, provider in enumerate(cloud):
            # Còn key thứ hai phía sau thì key chính chờ ngắn hơn, để key sau còn thời gian
            call_cap = (
                self.settings.primary_call_timeout_seconds
                if i < len(cloud) - 1
                else self.settings.llm_call_timeout_seconds
            )
            result, last_error = await self._try_provider(
                provider, full_messages, schema, deadline, call_cap,
                max_tokens=max_tokens, temperature=temperature, validate=validate, last_error=last_error,
                text_field=text_field,
            )
            if result is not None:
                return result

        if local is not None:
            local_timeout = self.settings.local_call_timeout_seconds
            result, last_error = await self._try_provider(
                local, full_messages, schema, self._clock() + local_timeout, local_timeout,
                max_tokens=max_tokens, temperature=temperature, validate=validate, last_error=last_error,
                text_field=text_field,
            )
            if result is not None:
                return result

        raise LLMError(last_error)

    async def _try_provider(
        self,
        provider: Provider,
        full_messages: list[dict[str, Any]],
        schema: type[T],
        deadline: float,
        call_cap: float,
        *,
        max_tokens: int,
        temperature: float,
        validate: Callable[[T], None] | None,
        last_error: str,
        text_field: str | None = None,
    ) -> tuple[T | None, str]:
        """Gọi một model, sinh lại 1 lần nếu sai định dạng.

        Trả (kết quả, lỗi cuối) khi thành công, (None, lỗi) khi lời gọi lỗi/hết giờ để thử model kế tiếp.
        Sai định dạng hai lần thì ném LLMError ngay.
        """
        for _ in range(MAX_FORMAT_ATTEMPTS):
            remaining = deadline - self._clock()
            if remaining < self.settings.min_attempt_seconds:
                return None, f"out of time ({last_error})"
            extra: dict[str, Any] = {}
            if provider.reasoning_effort:
                extra["reasoning_effort"] = provider.reasoning_effort
            try:
                resp = await provider.client.chat.completions.create(
                    model=provider.model,
                    messages=full_messages,
                    response_format={"type": "json_object"},
                    max_tokens=max_tokens,
                    temperature=temperature,
                    timeout=min(call_cap, remaining),
                    **extra,
                )
            except Exception as exc:  # timeout, mất mạng, 429, 5xx...
                last_error = f"{provider.name}: {type(exc).__name__}"
                # Log only the provider's validation reason, never request headers or prompts.
                status = getattr(exc, "status_code", None)
                code = getattr(exc, "code", None)
                message = getattr(exc, "message", None)
                if not message:
                    body = getattr(exc, "body", None)
                    error = body.get("error", body) if isinstance(body, dict) else None
                    if isinstance(error, dict):
                        message = error.get("message")
                        code = code or error.get("status") or error.get("code")
                safe_message = str(message)[:300] if message else ""
                logger.warning(
                    "LLM call failed: %s status=%s code=%s message=%s",
                    last_error,
                    status,
                    code,
                    safe_message,
                )
                return None, last_error  # chuyển sang model kế tiếp

            raw = resp.choices[0].message.content if resp.choices else None
            try:
                result = parse_json_output(raw, schema, text_field=text_field)
                if validate:
                    validate(result)
                return result, last_error
            except (ValueError, ValidationError) as exc:
                # json.JSONDecodeError, ValidationError và OutputRejected đều là ValueError
                last_error = f"{provider.name}: bad output ({type(exc).__name__})"
                # finish_reason "length" = bị cắt vì max_tokens; không log nội dung (có dữ liệu người dùng)
                finish = getattr(resp.choices[0], "finish_reason", None) if resp.choices else None
                logger.warning("LLM output rejected: %s, finish_reason=%s", last_error, finish)
        raise LLMError(last_error)  # sai định dạng hai lần: không thử model khác, trả 502

    # ---------- Embedding ----------

    async def embed(self, texts: list[str], *, timeout: float | None = None) -> np.ndarray:
        """Trả về ma trận (len(texts), dim) đã chuẩn hoá L2. Lỗi thì ném LLMError.

        Key chính lỗi thì thử key thứ hai (nếu có), mỗi lần tối đa `timeout`.
        """
        if not texts:
            raise ValueError("texts must not be empty")
        call_timeout = timeout if timeout is not None else self.settings.llm_call_timeout_seconds
        resp = None
        last_error = "embedding: no provider"
        for provider in (p for p in (self.embedder, self.embedder1) if p is not None):
            try:
                resp = await provider.client.embeddings.create(
                    model=provider.model, input=texts, timeout=call_timeout
                )
                break
            except Exception as exc:
                last_error = f"{provider.name}: {type(exc).__name__}"
                logger.warning("Embedding call failed: %s", last_error)
        if resp is None:
            raise LLMError(last_error)

        vectors = np.asarray([item.embedding for item in resp.data], dtype=np.float32)
        if vectors.ndim != 2 or vectors.shape[0] != len(texts):
            raise LLMError("embedding: unexpected shape")
        norms = np.linalg.norm(vectors, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        return vectors / norms
