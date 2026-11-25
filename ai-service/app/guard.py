"""Kiểm đầu ra của model trước khi trả cho backend.

Quy tắc trong server/docs_server/API.md "Giới hạn đầu ra AI": mọi con số trong câu trả lời phải lấy
từ dữ liệu backend gửi. Ở đây đọc từng con số trong câu trả lời (kể cả "4,2 triệu", "4.200.000đ",
"40%") và đối chiếu với các số có trong đầu vào.

- Số tiền, phần trăm, và số ≥ 100 luôn bị kiểm. Số trơn < 100 ("3 lần", "ngày 12") bỏ qua.
- Số viết tròn được chấp nhận theo độ chính xác người viết dùng: "4,2 triệu" khớp 4.180.000–4.249.999.
- `derived=True`: chấp nhận thêm tổng/hiệu của hai số đầu vào (vd. ngân sách − đã chi = còn lại).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import combinations
from typing import Any, Iterable

from app.llm import OutputRejected

_SCALES = {
    "tỷ": 1e9, "tỉ": 1e9, "ty": 1e9,
    "triệu": 1e6, "trieu": 1e6, "tr": 1e6,
    "nghìn": 1e3, "ngàn": 1e3, "nghin": 1e3, "ngan": 1e3, "k": 1e3,
}
_CURRENCY = {"đ", "d", "vnd", "vnđ", "đồng", "dong"}

_NUM_RE = re.compile(
    r"(?<![\w.,])"
    r"(?P<num>\d{1,3}(?:\.\d{3})+(?!\d)|\d{1,3}(?:,\d{3}){2,}(?!\d)|\d+(?:[.,]\d+)?)"
    r"\s*(?P<unit>%|tỷ|tỉ|triệu|trieu|tr|nghìn|ngàn|nghin|ngan|vnđ|vnd|đồng|đ|k)?"
    r"(?![^\W\d_])",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Number:
    text: str
    value: float
    tolerance: float  # nửa đơn vị của chữ số cuối người viết dùng
    checked: bool  # có cần đối chiếu với đầu vào không


def _parse_num(raw: str, unit: str | None) -> tuple[float, int]:
    """Trả về (giá trị, số chữ số thập phân)."""
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+", raw):
        # "4.200.000" hoặc "4.200": dấu chấm ngăn hàng nghìn (cách viết Việt Nam)
        # trừ "4.200 triệu" hiếm gặp; vẫn coi là hàng nghìn
        if raw.count(".") == 1 and unit and unit.lower() in _SCALES:
            return float(raw), len(raw.split(".")[1])
        return float(raw.replace(".", "")), 0
    if re.fullmatch(r"\d{1,3}(?:,\d{3}){2,}", raw):
        return float(raw.replace(",", "")), 0
    if "," in raw or "." in raw:
        whole, frac = re.split(r"[.,]", raw)
        # "1,500" không kèm đơn vị lớn: kiểu Anh, hàng nghìn
        if len(frac) == 3 and not (unit and unit.lower() in _SCALES):
            return float(whole + frac), 0
        return float(f"{whole}.{frac}"), len(frac)
    return float(raw), 0


def find_numbers(text: str) -> list[Number]:
    out: list[Number] = []
    for m in _NUM_RE.finditer(text or ""):
        unit = (m.group("unit") or "").lower()
        value, decimals = _parse_num(m.group("num"), unit)
        scale = _SCALES.get(unit, 1.0)
        tolerance = 0.5 * (10 ** -decimals) * scale
        if unit in _SCALES:
            value *= scale
        else:
            tolerance = max(tolerance, 0.5)
        checked = unit == "%" or unit in _SCALES or unit in _CURRENCY or value >= 100
        out.append(Number(m.group(0), value, tolerance, checked))
    return out


def collect_numbers(data: Any) -> set[float]:
    """Mọi con số trong dữ liệu đầu vào: số trong JSON và số viết trong chuỗi."""
    found: set[float] = set()

    def walk(v: Any) -> None:
        if isinstance(v, bool) or v is None:
            return
        if isinstance(v, (int, float)):
            found.add(float(v))
            found.add(abs(float(v)))
        elif isinstance(v, str):
            for n in find_numbers(v):
                found.add(n.value)
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, (list, tuple, set)):
            for x in v:
                walk(x)

    walk(data)
    return found


def _with_derived(values: Iterable[float], limit: int = 120) -> set[float]:
    base = sorted({v for v in values if v >= 1000})[:limit]  # chỉ ghép số tiền, không ghép phần trăm
    extra = {a + b for a, b in combinations(base, 2)} | {abs(a - b) for a, b in combinations(base, 2)}
    return set(values) | extra


def unsupported_numbers(text: str, allowed: set[float], *, derived: bool = False) -> list[str]:
    pool = _with_derived(allowed) if derived else allowed
    sorted_pool = sorted(pool)
    bad: list[str] = []
    for n in find_numbers(text):
        if not n.checked:
            continue
        if not _near(sorted_pool, n.value, n.tolerance):
            bad.append(n.text)
    return bad


def _near(sorted_pool: list[float], value: float, tol: float) -> bool:
    import bisect

    i = bisect.bisect_left(sorted_pool, value - tol)
    return i < len(sorted_pool) and sorted_pool[i] <= value + tol + 1e-9


def require_grounded_numbers(text: str, allowed: set[float], *, derived: bool = False) -> None:
    bad = unsupported_numbers(text, allowed, derived=derived)
    if bad:
        raise OutputRejected(f"numbers not in input: {bad[:5]}")


def count_sentences(text: str) -> int:
    # Không tách ở "4.200.000" hay "4,2": chỉ dấu câu theo sau là khoảng trắng hoặc hết chuỗi
    parts = [p for p in re.split(r"(?<=[.!?…])\s+", text.strip()) if p.strip()]
    return len(parts)


def require_max_sentences(text: str, limit: int) -> None:
    if not text.strip():
        raise OutputRejected("empty text")
    if count_sentences(text) > limit:
        raise OutputRejected(f"more than {limit} sentences")


def format_vnd(amount: int | float | None) -> str | None:
    """Cùng cách viết với backend (server/src/common/time.ts formatVnd): 4.200.000đ."""
    if amount is None:
        return None
    sign = "-" if amount < 0 else ""
    return f"{sign}{abs(round(amount)):,}".replace(",", ".") + "đ"
