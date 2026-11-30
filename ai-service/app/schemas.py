"""Kiểu dữ liệu theo phần "API nội bộ" trong server/docs_server/API.md.

Tên trường giữ camelCase đúng như hợp đồng với backend.
"""

from typing import Annotated, Literal

import re

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

RiskLevel = Literal["low", "medium", "high"]
Category = Literal[
    "food",
    "shopping",
    "bills",
    "transport",
    "family",
    "entertainment",
    "health",
    "transfer",
    "other",
]
CATEGORIES: tuple[str, ...] = Category.__args__  # type: ignore[attr-defined]

Amount = Annotated[int, Field(ge=0)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="ignore")


# ===== Dùng chung =====


class RiskReason(_Model):
    code: str
    message: str
    evidence: str | None = None


class ScamMatch(_Model):
    id: str
    title: str
    source: str
    url: str | None = None


class ScoredScamMatch(ScamMatch):
    score: float
    # Cách tìm ra kết quả: hai cách có thang điểm khác nhau nên dùng ngưỡng khác nhau (Settings.rag_min_score)
    via: Literal["embedding", "keyword"] = "keyword"


# ===== /health =====


class HealthResponse(_Model):
    status: Literal["ok"] = "ok"


# ===== /v1/rag/search =====


class RagSearchRequest(_Model):
    query: str = Field(min_length=1, max_length=2000)
    topK: int = Field(default=3, ge=1, le=10)


class RagSearchResponse(_Model):
    matches: list[ScoredScamMatch]


# ===== /v1/explain-risk =====


class Recipient(_Model):
    account: str | None = None
    bank: str | None = None
    name: str | None = None


class TransferInfo(_Model):
    amount: Amount | None = None
    recipient: Recipient | None = None
    note: str | None = None
    sourceUrl: str | None = None


class ExplainRiskRequest(_Model):
    riskScore: int = Field(ge=0, le=100)
    level: RiskLevel
    reasons: list[RiskReason] = Field(default_factory=list, max_length=20)
    transfer: TransferInfo = Field(default_factory=TransferInfo)


class ExplainRiskResponse(_Model):
    explanation: str
    scamMatch: ScamMatch | None = None


# ===== /v1/classify =====


class ClassifyItem(_Model):
    id: str
    counterparty: str | None = None
    note: str | None = None
    amount: Amount | None = None


class ClassifyRequest(_Model):
    transactions: list[ClassifyItem] = Field(min_length=1, max_length=50)


class ClassifyResult(_Model):
    id: str
    category: Category
    confidence: float = Field(ge=0, le=1)


class ClassifyResponse(_Model):
    results: list[ClassifyResult]


# ===== /v1/extract =====

ExtractKind = Literal["transaction_history", "invitation", "payment_page"]


# Ảnh base64 tối đa ~8 MB (ảnh gốc ~6 MB), chữ tối đa 20.000 ký tự
MAX_IMAGE_BASE64_CHARS = 8_000_000


class ExtractRequest(_Model):
    kind: ExtractKind
    imageBase64: str | None = Field(default=None, max_length=MAX_IMAGE_BASE64_CHARS)
    url: str | None = Field(default=None, max_length=2000)
    text: str | None = Field(default=None, max_length=20_000)

    @model_validator(mode="after")
    def _need_content(self):
        if not (self.imageBase64 or (self.text and self.text.strip())):
            raise ValueError("cần imageBase64 hoặc text")
        return self


def _loose_amount(v):
    """Model đôi khi trả "1.500.000đ" hoặc "2,5 triệu" thay vì số nguyên: đổi về int VND, không đọc được thì None."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return abs(int(round(v)))
    if isinstance(v, str):
        t = v.strip().lower()
        m = re.search(r"(\d+(?:[.,]\d+)*)\s*(tỷ|tỉ|triệu|tr|nghìn|ngàn|k)?", t)
        if not m:
            return None
        num, unit = m.group(1), m.group(2)
        scale = {"tỷ": 1e9, "tỉ": 1e9, "triệu": 1e6, "tr": 1e6, "nghìn": 1e3, "ngàn": 1e3, "k": 1e3}.get(unit or "", 1)
        if scale > 1:
            return int(round(float(num.replace(",", ".")) * scale)) if num.count(".") + num.count(",") <= 1 else None
        return int(re.sub(r"[.,]", "", num))
    return None


LooseAmount = Annotated[int | None, BeforeValidator(_loose_amount)]


def _loose_type(v):
    if v is None:
        return None
    t = str(v).strip().lower()
    if t in {"out", "chi", "ra", "debit", "-", "chuyển đi", "thanh toán"}:
        return "out"
    if t in {"in", "thu", "vào", "credit", "+", "nhận"}:
        return "in"
    return None


def _loose_list(v):
    return [str(x) for x in v if x] if isinstance(v, list) else []


def _image_text(v):
    # Chữ model đọc được trong ảnh (model làm OCR): gọn khoảng trắng, tối đa 1500 ký tự
    if not isinstance(v, str) or not v.strip():
        return None
    v = " ".join(v.split())
    return v[:1500]


def _links(v):
    # Link / tên miền nhìn thấy trong ảnh; backend tự chuẩn hoá và chấm bằng luật
    if not isinstance(v, list):
        return []
    out = []
    for x in v:
        if isinstance(x, str) and x.strip() and len(x) <= 300 and x.strip() not in out:
            out.append(x.strip())
    return out[:5]


ImageText = Annotated[str | None, BeforeValidator(_image_text)]
Links = Annotated[list[str], BeforeValidator(_links)]


class InvitationExtract(_Model):
    kind: Literal["invitation"] = "invitation"
    merchantName: str | None = None
    amount: LooseAmount = None
    recipient: str | None = None
    claims: Annotated[list[str], BeforeValidator(_loose_list)] = Field(default_factory=list)
    text: ImageText = None
    links: Links = Field(default_factory=list)


def _short_text(v):
    # Một câu mô tả: cắt bớt nếu model viết dài, bỏ chuỗi rỗng
    if not isinstance(v, str) or not v.strip():
        return None
    v = " ".join(v.split())
    return v if len(v) <= 300 else v[:297].rstrip() + "..."


class PaymentPageExtract(_Model):
    kind: Literal["payment_page"] = "payment_page"
    merchantName: str | None = None
    domain: str | None = None
    amount: LooseAmount = None
    recipient: str | None = None
    redFlags: Annotated[list[str], BeforeValidator(_loose_list)] = Field(default_factory=list)
    # Trang này là gì, của ai (dùng cho /link-check: "link trỏ tới đâu")
    summary: Annotated[str | None, BeforeValidator(_short_text)] = None
    text: ImageText = None
    links: Links = Field(default_factory=list)


class ExtractedTransaction(_Model):
    date: str | None = None
    amount: LooseAmount = None
    type: Annotated[Literal["in", "out"] | None, BeforeValidator(_loose_type)] = None
    counterparty: str | None = None
    note: str | None = None


class TransactionHistoryExtract(_Model):
    kind: Literal["transaction_history"] = "transaction_history"
    # Quá 50 dòng thì cắt bớt, không bắt model sinh lại
    transactions: Annotated[
        list[ExtractedTransaction], BeforeValidator(lambda v: v[:50] if isinstance(v, list) else [])
    ] = Field(default_factory=list)


ExtractResponse = Annotated[
    InvitationExtract | PaymentPageExtract | TransactionHistoryExtract,
    Field(discriminator="kind"),
]


# ===== /v1/summarize-month =====


class CategoryStat(_Model):
    category: str
    amount: Amount
    changePct: int | None = None


class MonthStats(_Model):
    month: str = Field(pattern=r"^\d{4}-\d{2}$")
    totalOut: Amount
    totalIn: Amount
    monthlyBudget: Amount = 0
    budgetRemaining: int | None = None
    byCategory: list[CategoryStat] = Field(default_factory=list)
    changeVsLastMonth: int | None = None


class SummarizeMonthRequest(_Model):
    stats: MonthStats


class SummarizeMonthResponse(_Model):
    summary: str


# ===== /v1/chat =====


class ChatTurn(_Model):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(_Model):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list)
    # Backend tự dựng context; AI chỉ đọc, không kiểm chi tiết từng trường.
    context: dict = Field(default_factory=dict)


class ChatResponse(_Model):
    reply: str


# ===== Lỗi =====


class ErrorBody(_Model):
    code: str
    message: str


class ErrorResponse(_Model):
    error: ErrorBody
