"""Logic của từng endpoint, tách khỏi router để test không cần HTTP."""

import json
from typing import Any

CATEGORY_VI = {
    "food": "ăn uống",
    "shopping": "mua sắm",
    "bills": "hoá đơn",
    "transport": "đi lại",
    "family": "gia đình",
    "entertainment": "giải trí",
    "health": "sức khoẻ",
    "transfer": "chuyển khoản",
    "other": "khác",
}


def as_data(obj: Any) -> str:
    """Dữ liệu gửi model dưới dạng JSON gọn, giữ tiếng Việt có dấu."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
