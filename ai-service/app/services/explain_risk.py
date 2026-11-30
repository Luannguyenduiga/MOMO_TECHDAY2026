"""POST /v1/explain-risk: RAG tìm thủ đoạn giống nhất, rồi LLM viết 1–3 câu giải thích."""

from __future__ import annotations

import re
import time

from pydantic import BaseModel

from app.config import Settings
from app.guard import collect_numbers, format_vnd, require_grounded_numbers, require_max_sentences
from app.llm import LLMClient, OutputRejected
from app.prompts import load_prompt
from app.rag.search import ScamIndex, normalize
from app.schemas import ExplainRiskRequest, ExplainRiskResponse, ScamMatch
from app.services import as_data

MAX_TOKENS = 200
MAX_SENTENCES = 3
MAX_WHAT_TO_DO = 3

# Câu quy kết người nhận ("đây là kẻ lừa đảo", "chắc chắn lừa đảo") – trái quy tắc giọng văn
_ACCUSE_RE = re.compile(r"(ke|ten|nguoi) lua dao|chac chan (la )?lua|day la lua dao|la mot vu lua dao")


class _ExplainOut(BaseModel):
    explanation: str


def build_query(body: ExplainRiskRequest) -> str:
    parts = [r.message for r in body.reasons]
    parts += [r.evidence for r in body.reasons if r.evidence]
    if body.transfer.note:
        parts.append(body.transfer.note)
    return " ".join(parts).strip()


async def explain_risk(
    body: ExplainRiskRequest, *, llm: LLMClient, rag: ScamIndex, settings: Settings
) -> ExplainRiskResponse:
    started = time.monotonic()

    scam_match: ScamMatch | None = None
    what_to_do: list[str] = []
    query = build_query(body)
    if query:
        matches = await rag.search(query, 1, llm, embed_timeout=settings.rag_embed_timeout_seconds)
        if matches and matches[0].score >= settings.rag_min_score(matches[0].via):
            m = matches[0]
            scam_match = ScamMatch(id=m.id, title=m.title, source=m.source, url=m.url)
            # Cách xử lý theo nguồn chính thống: lời khuyên bám đúng thủ đoạn thay vì câu chung chung
            what_to_do = next((s.get("whatToDo", []) for s in rag.scams if s["id"] == m.id), [])[:MAX_WHAT_TO_DO]

    data = {
        "level": body.level,
        "reasons": [r.model_dump(exclude_none=True) for r in body.reasons],
        "transfer": {
            "amount": body.transfer.amount,
            "amountText": format_vnd(body.transfer.amount),
            "recipientName": body.transfer.recipient.name if body.transfer.recipient else None,
            "note": body.transfer.note,
            "sourceUrl": body.transfer.sourceUrl,
        },
        "scamMatch": {"title": scam_match.title, "whatToDo": what_to_do} if scam_match else None,
    }
    # Không cho riskScore vào tập số hợp lệ: model không được nhắc điểm rủi ro
    allowed = collect_numbers(data)

    def validate(out: _ExplainOut) -> None:
        text = out.explanation
        require_max_sentences(text, MAX_SENTENCES)
        require_grounded_numbers(text, allowed)
        if _ACCUSE_RE.search(normalize(text)):
            raise OutputRejected("accuses recipient")

    out = await llm.chat_json(
        [
            {"role": "system", "content": load_prompt("explain_risk")},
            {"role": "user", "content": f"Dữ liệu: {as_data(data)}"},
        ],
        _ExplainOut,
        max_tokens=MAX_TOKENS,
        validate=validate,
        budget=settings.request_budget_seconds - (time.monotonic() - started),
    )
    return ExplainRiskResponse(explanation=out.explanation.strip(), scamMatch=scam_match)
