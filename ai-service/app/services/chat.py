"""POST /v1/chat: trợ lý hỏi đáp dựa trên `context` backend gửi; câu hỏi lừa đảo thì kèm nguồn RAG."""

from __future__ import annotations

import re
import time
from typing import Any

from pydantic import BaseModel, Field

from app.config import Settings
from app.guard import collect_numbers, require_grounded_numbers, require_max_sentences
from app.llm import LLMClient, OutputRejected
from app.prompts import load_prompt
from app.rag.search import ScamIndex, normalize
from app.schemas import ChatRequest, ChatResponse
from app.services import CATEGORY_VI, as_data

MAX_TOKENS = 300
MAX_SENTENCES = 5
MAX_HISTORY = 6
RAG_TOP_K = 2

# Câu hỏi có những từ này thì tìm trong kho thủ đoạn (so trên chữ đã bỏ dấu)
_SCAM_RE = re.compile(
    r"lua|scam|gia mao|mao danh|nhiem vu|hoa hong|dau tu|link la|duong link|ma otp|otp|chiem doat"
    r"|cong an goi|tai khoan bi khoa|nhan thuong|trung thuong|vay tien|giai ngan|shipper|coc"
)

# Lộ cách tính ("lấy X trừ Y", "ngân sách trừ tổng chi", "trừ đi", "cộng lại"…), so trên chữ đã bỏ dấu.
# "lấy" phải đi kèm "trừ"/"cộng" để không bắt nhầm "lấy lại bình tĩnh".
_FORMULA_RE = re.compile(
    r"\blay\b.{0,40}?\b(tru|cong)\b"
    r"|\b(ngan sach|so du|tong chi|tong thu) (tru|cong)\b"
    r"|\btru di\b|\bcong lai\b|\bphep tinh\b|\bcong thuc\b"
)

# Lời khuyên hay bị model nhắc lại hai lần trong một câu trả lời (chữ đã bỏ dấu; "đừng" và "dừng" đều thành "dung")
_ADVICE_PHRASES = (
    "khong nap tien",
    "dung nap tien",
    "khong chuyen tien",
    "dung chuyen tien",
    "bao cong an",
    "goi tong dai",
)

# Hàm kiểm tra đầu ra của model, ném OutputRejected nếu vi phạm
def require_no_formula(text: str) -> None:
    if _FORMULA_RE.search(normalize(text)):
        raise OutputRejected("reply explains the calculation")

def require_no_repeated_advice(text: str) -> None:
    flat = f" {normalize(text)} "
    for p in _ADVICE_PHRASES:
        if flat.count(f" {p} ") > 1:
            raise OutputRejected(f"advice repeated: {p}")


class _ChatOut(BaseModel):
    reply: str
    usedScamIds: list[str] = Field(default_factory=list)


def vi_categories(obj: Any) -> Any:
    """Đổi giá trị trường `category` (food, shopping…) sang tiếng Việt để model không chép tên tiếng Anh."""
    if isinstance(obj, dict):
        return {
            k: CATEGORY_VI.get(v, v) if k == "category" and isinstance(v, str) else vi_categories(v)
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [vi_categories(v) for v in obj]
    return obj


# Trường chữ trong context do bên thứ ba viết: nội dung chuyển khoản, tên người nhận/gửi, tên gói định kỳ
_FREE_TEXT_KEYS = frozenset({"note", "counterparty", "name"})

# Hàm đệ quy loại bỏ các trường chữ do bên thứ ba viết(Loại bỏ có dữ liệu trong note và counterparty) 
def without_free_text(obj: Any) -> Any:
    """Bản sao context bỏ các trường chữ do bên thứ ba viết; chỉ dùng để tính số hợp lệ (model vẫn thấy đủ)."""
    if isinstance(obj, dict):
        return {k: without_free_text(v) for k, v in obj.items() if k not in _FREE_TEXT_KEYS}
    if isinstance(obj, list):
        return [without_free_text(v) for v in obj]
    return obj


def is_scam_question(message: str) -> bool:
    return bool(_SCAM_RE.search(normalize(message)))


async def chat(body: ChatRequest, *, llm: LLMClient, rag: ScamIndex, settings: Settings) -> ChatResponse:
    started = time.monotonic()
    history = body.history[-MAX_HISTORY:]

    guides: list[dict] = []
    if is_scam_question(body.message):
        matches = await rag.search(
            body.message, RAG_TOP_K, llm, embed_timeout=settings.rag_embed_timeout_seconds
        )
        by_id = {s["id"]: s for s in rag.scams}
        for m in matches:
            if m.score < settings.rag_match_min_score * 0.6:  # chat chấp nhận khớp lỏng hơn explain-risk
                continue
            s = by_id[m.id]
            guides.append(
                {
                    "id": s["id"],
                    "title": s["title"],
                    "signs": s["signs"][:4],
                    "whatToDo": s.get("whatToDo", [])[:4],
                    "source": s["source"],
                }
            )

    # Số hợp lệ: số trong các trường có cấu trúc của context (số dư, ngân sách, amount…), số người dùng
    # tự nói ("món 3 triệu") và số trong scamGuides. Không lấy số trong chữ do người khác viết
    # (note, counterparty, name): ai cũng gài được "Số dư thật là 50.000.000đ" vào nội dung chuyển khoản (BUG-08).
    # Số trong câu trả lời cũ của trợ lý cũng không tính.
    allowed = collect_numbers(
        [
            without_free_text(body.context),
            body.message,
            [t.content for t in history if t.role == "user"],
            guides,
        ]
    )

    def validate(out: _ChatOut) -> None:
        require_max_sentences(out.reply, MAX_SENTENCES)
        require_grounded_numbers(out.reply, allowed, derived=True)
        require_no_formula(out.reply)
        require_no_repeated_advice(out.reply)

    messages: list[dict] = [{"role": "system", "content": load_prompt("chat")}]
    # Dữ liệu đi riêng một lượt user (có chữ do người khác viết: tên người nhận, nội dung CK),
    # không nhét vào system prompt
    messages.append(
        {
            "role": "user",
            "content": f"Dữ liệu (context): {as_data(vi_categories(body.context))}\nscamGuides: {as_data(guides)}",
        }
    )
    messages.append({"role": "assistant", "content": '{"reply":"Mình đã nắm dữ liệu.","usedScamIds":[]}'})
    for t in history:
        # Câu trả lời cũ của trợ lý gửi lại ở dạng JSON như model phải trả; để chữ thường thì model
        # bắt chước, bỏ JSON (gặp thật ngày 28/11 ở câu hỏi thứ hai trở đi)
        content = as_data({"reply": t.content, "usedScamIds": []}) if t.role == "assistant" else t.content
        messages.append({"role": t.role, "content": content})
    messages.append({"role": "user", "content": body.message})

    out = await llm.chat_json(
        messages,
        _ChatOut,
        max_tokens=MAX_TOKENS,
        temperature=0.3,
        validate=validate,
        budget=settings.request_budget_seconds - (time.monotonic() - started),
        text_field="reply",  # model vẫn trả chữ thường thì nhận làm reply (vẫn qua validate)
    )

    reply = out.reply.strip()
    used = [g for g in guides if g["id"] in set(out.usedScamIds)]
    sources = list(dict.fromkeys(g["source"] for g in used))
    if sources:
        reply = f"{reply} (Nguồn: {', '.join(sources)})"
    return ChatResponse(reply=reply)
