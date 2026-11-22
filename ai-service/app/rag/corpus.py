"""Đọc và kiểm kho thủ đoạn data/scams.json."""

from __future__ import annotations

import json
from pathlib import Path

from app.config import SERVICE_DIR

DATA_DIR = SERVICE_DIR / "data"
SCAMS_PATH = DATA_DIR / "scams.json"
INDEX_PATH = DATA_DIR / "scams_index.npz"
REQUIRED = ("id", "title", "signs", "howItWorks", "whatToDo", "source")


def load_scams(path: Path = SCAMS_PATH) -> list[dict]:
    scams = json.loads(path.read_text(encoding="utf-8"))
    ids = set()
    for item in scams:
        missing = [k for k in REQUIRED if not item.get(k)]
        if missing:
            raise ValueError(f"{item.get('id', '?')}: thiếu {missing}")
        if item["id"] in ids:
            raise ValueError(f"id trùng: {item['id']}")
        ids.add(item["id"])
    return scams


def scam_text(item: dict) -> str:
    """Chuỗi dùng để tính embedding cho một thủ đoạn."""
    return f"{item['title']}. Dấu hiệu: {'; '.join(item['signs'])}. {item['howItWorks']}"
