"""Kiểu dữ liệu theo phần "API nội bộ" trong server/docs_server/API.md.

Tên trường giữ camelCase đúng như hợp đồng với backend.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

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


class ExtractRequest(_Model):
    kind: ExtractKind
    imageBase64: str | None = None
    url: str | None = None
    text: str | None = None


class InvitationExtract(_Model):
    kind: Literal["invitation"] = "invitation"
    merchantName: str | None = None
    amount: Amount | None = None
    recipient: str | None = None
    claims: list[str] = Field(default_factory=list)


class PaymentPageExtract(_Model):
    kind: Literal["payment_page"] = "payment_page"
    merchantName: str | None = None
    domain: str | None = None
    amount: Amount | None = None
    recipient: str | None = None
    redFlags: list[str] = Field(default_factory=list)


class ExtractedTransaction(_Model):
    date: str | None = None
    amount: Amount | None = None
    type: Literal["in", "out"] | None = None
    counterparty: str | None = None
    note: str | None = None


class TransactionHistoryExtract(_Model):
    kind: Literal["transaction_history"] = "transaction_history"
    transactions: list[ExtractedTransaction] = Field(default_factory=list)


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
