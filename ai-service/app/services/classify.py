"""POST /v1/classify: phân loại cả lô (≤ 50 giao dịch) trong một lời gọi model."""

from __future__ import annotations

from pydantic import BaseModel, Field

from app.llm import LLMClient
from app.prompts import load_prompt
from app.schemas import CATEGORIES, ClassifyRequest, ClassifyResponse, ClassifyResult
from app.services import as_data

# ~25 token mỗi dòng kết quả × 50 dòng, dư cho JSON
MAX_TOKENS = 1800


class _Item(BaseModel):
    id: str
    category: str  # để str: nhóm lạ ép về "other" thay vì bắt model sinh lại
    confidence: float = 0.5


class _ClassifyOut(BaseModel):
    results: list[_Item] = Field(default_factory=list)


async def classify(body: ClassifyRequest, *, llm: LLMClient) -> ClassifyResponse:
    rows = [
        {"id": t.id, "counterparty": t.counterparty or "", "note": t.note or "", "amount": t.amount}
        for t in body.transactions
    ]
    out = await llm.chat_json(
        [
            {"role": "system", "content": load_prompt("classify")},
            {"role": "user", "content": f"Giao dịch: {as_data(rows)}"},
        ],
        _ClassifyOut,
        max_tokens=MAX_TOKENS,
        temperature=0.0,
        allow_local=True,  # hết Gemini thì dùng khoanda-classify (Ollama) nếu có cấu hình
    )

    by_id: dict[str, _Item] = {}
    for item in out.results:
        by_id.setdefault(item.id, item)

    results: list[ClassifyResult] = []
    for t in body.transactions:
        item = by_id.get(t.id)
        if item is None:
            # Model bỏ sót dòng: trả "other" độ tin 0 để backend dùng luật của mình
            results.append(ClassifyResult(id=t.id, category="other", confidence=0.0))
            continue
        category = item.category.strip().lower()
        confidence = min(1.0, max(0.0, float(item.confidence)))
        if category not in CATEGORIES:
            category, confidence = "other", min(confidence, 0.3)
        results.append(ClassifyResult(id=t.id, category=category, confidence=round(confidence, 2)))
    return ClassifyResponse(results=results)
