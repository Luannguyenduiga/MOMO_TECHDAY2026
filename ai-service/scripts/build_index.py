"""Tính embedding cho kho thủ đoạn → data/scams_index.npz.

Chạy từ thư mục ai-service:  python scripts/build_index.py
Đổi AI_MODEL_EMBEDDING thì phải chạy lại script này.
"""
# This is file to build the embedding index for scams. It reads the scams.json file, computes embeddings for each scam description using the LLMClient, and saves the resulting vectors and IDs to a .npz file for later use in similarity searches or other applications.

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import numpy as np

SERVICE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SERVICE_DIR))

from app.config import get_settings  # noqa: E402
from app.llm import LLMClient  # noqa: E402
from app.rag.corpus import INDEX_PATH, load_scams, scam_text  # noqa: E402

BATCH = 16


async def main() -> None:
    settings = get_settings()
    scams = load_scams()
    llm = LLMClient(settings)
    texts = [scam_text(s) for s in scams]

    chunks = []
    for i in range(0, len(texts), BATCH):
        chunks.append(await llm.embed(texts[i : i + BATCH], timeout=60))
        print(f"  {min(i + BATCH, len(texts))}/{len(texts)}")
    vectors = np.vstack(chunks).astype(np.float32)

    np.savez(
        INDEX_PATH,
        ids=np.array([s["id"] for s in scams]),
        vectors=vectors,
        model=np.array(settings.ai_model_embedding),
    )
    print(f"Đã lưu {INDEX_PATH.name}: {vectors.shape[0]} mục, {vectors.shape[1]} chiều, model {settings.ai_model_embedding}")


if __name__ == "__main__":
    asyncio.run(main())
