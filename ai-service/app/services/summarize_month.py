"""POST /v1/summarize-month: 2–4 câu tổng kết, mọi con số lấy nguyên từ `stats`."""

from __future__ import annotations

from pydantic import BaseModel

from app.guard import collect_numbers, format_vnd, require_grounded_numbers, require_max_sentences
from app.llm import LLMClient, OutputRejected
from app.prompts import load_prompt
from app.rag.search import normalize
from app.schemas import SummarizeMonthRequest, SummarizeMonthResponse
from app.services import CATEGORY_VI, as_data

MAX_TOKENS = 250
MAX_SENTENCES = 4


class _SummaryOut(BaseModel):
    summary: str


def build_data(body: SummarizeMonthRequest) -> dict:
    s = body.stats
    has_budget = s.monthlyBudget > 0
    data: dict = {
        "month": s.month,
        "totalOut": s.totalOut,
        "totalOutText": format_vnd(s.totalOut),
        "totalIn": s.totalIn,
        "totalInText": format_vnd(s.totalIn),
        "hasBudget": has_budget,
        "changeVsLastMonth": s.changeVsLastMonth,
        "byCategory": [
            {
                "categoryName": CATEGORY_VI.get(c.category, c.category),
                "amount": c.amount,
                "amountText": format_vnd(c.amount),
                "changePct": c.changePct,
            }
            for c in sorted(s.byCategory, key=lambda c: -c.amount)
        ],
    }
    if has_budget:
        data["monthlyBudget"] = s.monthlyBudget
        data["monthlyBudgetText"] = format_vnd(s.monthlyBudget)
        if s.budgetRemaining is not None:
            data["budgetRemaining"] = s.budgetRemaining
            if s.budgetRemaining >= 0:
                data["budgetRemainingText"] = format_vnd(s.budgetRemaining)
            else:
                data["budgetOverText"] = format_vnd(-s.budgetRemaining)
    return data


async def summarize_month(body: SummarizeMonthRequest, *, llm: LLMClient) -> SummarizeMonthResponse:
    data = build_data(body)
    allowed = collect_numbers(data)
    has_budget = data["hasBudget"]

    def validate(out: _SummaryOut) -> None:
        require_max_sentences(out.summary, MAX_SENTENCES)
        require_grounded_numbers(out.summary, allowed)
        if not has_budget and "ngan sach" in normalize(out.summary):
            raise OutputRejected("mentions budget although none is set")

    out = await llm.chat_json(
        [
            {"role": "system", "content": load_prompt("summarize_month")},
            {"role": "user", "content": f"Dữ liệu: {as_data(data)}"},
        ],
        _SummaryOut,
        max_tokens=MAX_TOKENS,
        validate=validate,
    )
    return SummarizeMonthResponse(summary=out.summary.strip())
