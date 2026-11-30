"""Tìm thủ đoạn lừa đảo giống nhất: cosine trên embedding tính sẵn, dự phòng bằng từ khoá.

Index (data/scams_index.npz) nạp một lần lúc khởi động. Index thiếu, lệch id với scams.json
hoặc tính bằng model embedding khác thì chỉ dùng từ khoá (log cảnh báo, không chết service).
"""

from __future__ import annotations

import logging
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from app.llm import LLMClient, LLMError
from app.rag.corpus import INDEX_PATH, SCAMS_PATH, load_scams
from app.schemas import ScoredScamMatch

logger = logging.getLogger(__name__)

# Từ quá phổ biến, không giúp phân biệt thủ đoạn
STOPWORDS = {
    "va", "la", "cua", "cho", "co", "khong", "duoc", "mot", "cac", "nhung", "de", "voi", "tu",
    "trong", "khi", "thi", "nay", "do", "da", "se", "bi", "ra", "vao", "len", "nguoi", "ban",
    "toi", "minh", "hay", "neu", "roi", "con", "lai", "theo", "ve", "nhu", "tren", "duoi",
}


def normalize(text: str) -> str:
    """Bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ và số: 'Nạp TIỀN!' → 'nap tien'."""
    text = text.lower().replace("đ", "d")
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return " ".join(re.findall(r"[a-z0-9]+", text))


def tokens(text: str) -> set[str]:
    return {t for t in normalize(text).split() if len(t) >= 2 and t not in STOPWORDS}


@dataclass
class _Entry:
    item: dict
    phrases: list[str]  # cụm từ khoá ≥ 2 chữ đã chuẩn hoá, khớp nguyên cụm
    words: set[str]  # từ trong title + signs + keywords


@dataclass
class ScamIndex:
    scams: list[dict]
    vectors: np.ndarray | None = None  # (n, dim), đã chuẩn hoá L2; None = chỉ dùng từ khoá
    _entries: list[_Entry] = field(init=False, repr=False)

    def __post_init__(self) -> None:
        if self.vectors is not None:
            if self.vectors.ndim != 2 or self.vectors.shape[0] != len(self.scams):
                raise ValueError("vectors phải có đúng một dòng cho mỗi thủ đoạn")
            norms = np.linalg.norm(self.vectors, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            self.vectors = (self.vectors / norms).astype(np.float32)
        self._entries = []
        for s in self.scams:
            # Chỉ cụm ≥ 2 chữ; từ đơn ("zalo") đã được tính trong phần trùng từ, cộng nữa là tính hai lần
            phrases = [p for p in (normalize(k) for k in s.get("keywords", [])) if " " in p]
            words = tokens(" ".join([s["title"], *s["signs"], *s.get("keywords", [])]))
            self._entries.append(_Entry(s, phrases, words))
        # IDF: từ có ở nhiều thủ đoạn ("chuyen", "bao", "zalo") nhẹ ký hơn từ đặc trưng ("sep", "shipper")
        n = len(self._entries)
        df: dict[str, int] = {}
        for e in self._entries:
            for w in e.words:
                df[w] = df.get(w, 0) + 1
        self._idf = {w: float(np.log((n + 1) / (c + 1)) + 1.0) for w, c in df.items()}

    # ---------- Nạp ----------

    @classmethod
    def load(
        cls,
        embedding_model: str | None = None,
        scams_path: Path = SCAMS_PATH,
        index_path: Path = INDEX_PATH,
    ) -> ScamIndex:
        scams = load_scams(scams_path)
        if not index_path.exists():
            logger.warning("RAG: không thấy %s, chỉ tìm bằng từ khoá", index_path.name)
            return cls(scams)

        data = np.load(index_path)
        ids = [str(i) for i in data["ids"]]
        index_model = str(data["model"]) if "model" in data.files else ""
        if embedding_model and index_model and index_model != embedding_model:
            logger.warning(
                "RAG: index tính bằng %s nhưng cấu hình là %s, chạy lại scripts/build_index.py."
                " Tạm thời chỉ tìm bằng từ khoá.",
                index_model,
                embedding_model,
            )
            return cls(scams)
        if ids != [s["id"] for s in scams]:
            logger.warning("RAG: id trong index lệch với scams.json, chạy lại scripts/build_index.py")
            return cls(scams)
        return cls(scams, data["vectors"])

    @property
    def dim(self) -> int | None:
        return None if self.vectors is None else int(self.vectors.shape[1])

    # ---------- Tìm ----------

    async def search(
        self, query: str, top_k: int, llm: LLMClient, *, embed_timeout: float | None = None
    ) -> list[ScoredScamMatch]:
        """Embedding trước; gọi embedding lỗi hoặc không có index thì dùng từ khoá.

        `embed_timeout`: dùng khi RAG chỉ là một bước trong request khác (explain-risk, chat).
        """
        if self.vectors is not None:
            try:
                q = (await llm.embed([query], timeout=embed_timeout))[0]
                if q.shape[0] == self.dim:
                    return self._top(self.vectors @ q, top_k, via="embedding")
                logger.warning("RAG: embedding %d chiều, index %d chiều", q.shape[0], self.dim)
            except LLMError as exc:
                logger.warning("RAG: embedding lỗi (%s), dùng từ khoá", exc)
        return self.keyword_search(query, top_k)

    def keyword_search(self, query: str, top_k: int) -> list[ScoredScamMatch]:
        """Điểm 0–1: mỗi cụm từ khoá khớp nguyên cụm +0.25, cộng 0.5 × tỉ lệ trọng số IDF của câu hỏi
        có trong thủ đoạn (chỉ tính từ có trong kho; từ lạ như số tiền không kéo điểm xuống).

        Thang điểm cố ý thấp hơn cosine để explain-risk không gắn nhầm khi chỉ khớp lơ mơ.
        """
        q_norm = f" {normalize(query)} "
        q_words = {w for w in tokens(query) if w in self._idf}
        if not q_words:
            return []
        total = sum(self._idf[w] for w in q_words)
        scores = np.zeros(len(self._entries), dtype=np.float32)
        for i, e in enumerate(self._entries):
            phrase_hits = sum(1 for p in e.phrases if f" {p} " in q_norm)
            overlap = sum(self._idf[w] for w in q_words & e.words) / total
            scores[i] = min(1.0, 0.25 * phrase_hits + 0.5 * overlap)
        return self._top(scores, top_k, min_score=1e-6)

    def _top(
        self, scores: np.ndarray, top_k: int, min_score: float = -1.0, via: str = "keyword"
    ) -> list[ScoredScamMatch]:
        order = np.argsort(-scores, kind="stable")[:top_k]
        return [
            ScoredScamMatch(
                id=s["id"],
                title=s["title"],
                source=s["source"],
                url=s.get("url"),
                score=round(float(scores[i]), 4),
                via=via,
            )
            for i in order
            if scores[i] >= min_score
            for s in [self.scams[i]]
        ]
