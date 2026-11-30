"""Đo Faithfulness + Answer Relevance của /v1/explain-risk (RAG + Gemini) bằng LLM-as-judge.

Chạy 43 tình huống của scripts/eval_rag.py qua explain_risk() với cấu hình thật (ngân sách 3,6 s),
rồi nhờ Gemini chấm (ngân sách rộng hơn). Gọi khoảng 86 lần Gemini, giãn nhịp nên mất ~8 phút.

    python scripts/eval_explain_risk.py          # chạy tiếp từ file kết quả nếu đã có
    python scripts/eval_explain_risk.py --fresh  # xoá kết quả cũ, chạy lại từ đầu

Kết quả từng câu: data/rag_eval/explain_risk_results.jsonl
"""
import argparse
import asyncio
import json
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))
from eval_rag import QUERIES  # noqa
from pydantic import BaseModel  # noqa
from app.config import get_settings  # noqa
from app.llm import LLMClient  # noqa
from app.rag.search import ScamIndex  # noqa
from app.schemas import ExplainRiskRequest  # noqa
from app.services.explain_risk import explain_risk  # noqa

OUT = ROOT / "data" / "rag_eval" / "explain_risk_results.jsonl"
PAUSE = 4.5  # giãn nhịp tránh 429

JUDGE = """Bạn là giám khảo chấm lời giải thích rủi ro của một ví điện tử.
Đầu vào gồm: TÌNH HUỐNG người dùng, DỮ LIỆU hệ thống đưa cho AI (lý do rủi ro, thông tin giao dịch, thủ đoạn RAG tìm được), và LỜI GIẢI THÍCH AI viết.

Chấm 2 tiêu chí:
1. faithful (true/false): MỌI ý trong lời giải thích đều suy ra được từ DỮ LIỆU (không bịa số tiền, tên, sự kiện, thủ đoạn khác). Lời khuyên chung an toàn (ví dụ "đừng chuyển tiền khi chưa xác minh", "không cung cấp OTP") được coi là hợp lệ.
2. relevance (1–5): lời giải thích có giúp người dùng hiểu VÌ SAO tình huống này đáng ngờ và nên làm gì không. 5 = nói đúng trọng tâm tình huống, rõ ràng; 3 = đúng nhưng chung chung; 1 = lạc đề.

Trả JSON: {"faithful": bool, "unsupported": "ý không có căn cứ, rỗng nếu không có", "relevance": số nguyên 1-5, "why": "ngắn gọn"}"""


class Verdict(BaseModel):
    faithful: bool
    unsupported: str = ""
    relevance: int
    why: str = ""


async def main(fresh: bool):
    if fresh and OUT.exists():
        OUT.unlink()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    s = get_settings()
    llm = LLMClient(s)
    judge_settings = s.model_copy(update={"request_budget_seconds": 30.0, "llm_call_timeout_seconds": 25.0,
                                          "primary_call_timeout_seconds": 12.0})
    judge = LLMClient(judge_settings)
    rag = ScamIndex.load(s.ai_model_embedding)
    by_id = {x["id"]: x for x in rag.scams}

    done = {}
    if OUT.exists():
        for line in OUT.read_text(encoding="utf-8").splitlines():
            r = json.loads(line); done[r["query"]] = r

    with OUT.open("a", encoding="utf-8") as f:
        for q, rel in QUERIES:
            if q in done:
                continue
            body = ExplainRiskRequest(
                riskScore=80, level="high",
                reasons=[{"code": "suspicious_note", "message": "Nội dung giao dịch có dấu hiệu lừa đảo", "evidence": q}],
                transfer={"amount": 2_000_000, "recipient": {"name": "NGUYEN VAN A", "bank": "MB"}, "note": q},
            )
            t0 = time.monotonic()
            row = {"query": q, "relevant": rel}
            try:
                res = await explain_risk(body, llm=llm, rag=rag, settings=s)
                row.update(ok=True, latency=round(time.monotonic() - t0, 2), explanation=res.explanation,
                           match=res.scamMatch.id if res.scamMatch else None)
            except Exception as e:
                row.update(ok=False, latency=round(time.monotonic() - t0, 2), error=type(e).__name__)
            await asyncio.sleep(PAUSE)
            if row["ok"]:
                m = by_id.get(row["match"]) if row["match"] else None
                data = {"reasons": [r.model_dump() for r in body.reasons],
                        "transfer": body.transfer.model_dump(exclude_none=True),
                        "scamMatch": {"title": m["title"], "whatToDo": m.get("whatToDo", [])[:3]} if m else None}
                msg = (f"TÌNH HUỐNG: {q}\n\nDỮ LIỆU: {json.dumps(data, ensure_ascii=False)}\n\n"
                       f"LỜI GIẢI THÍCH: {row['explanation']}")
                for _ in range(3):
                    try:
                        v = await judge.chat_json([{"role": "system", "content": JUDGE}, {"role": "user", "content": msg}],
                                                  Verdict, max_tokens=300, temperature=0)
                        row["verdict"] = v.model_dump(); break
                    except Exception as e:
                        row["judge_error"] = type(e).__name__; await asyncio.sleep(20)
                await asyncio.sleep(PAUSE)
            f.write(json.dumps(row, ensure_ascii=False) + "\n"); f.flush()
            print(("OK " if row.get("verdict") else "ERR"), row.get("latency"), q[:50], flush=True)

    rows = [json.loads(l) for l in OUT.read_text(encoding="utf-8").splitlines()]
    ok = [r for r in rows if r["ok"]]
    judged = [r for r in ok if r.get("verdict")]
    print("\n=== Tổng hợp ===")
    print("n", len(rows), "AI trả lời được", len(ok), "đã chấm", len(judged))
    print("match đúng thủ đoạn", sum(1 for r in ok if r.get("match") in r["relevant"]), "/", len(ok))
    print("faithful", sum(r["verdict"]["faithful"] for r in judged), "/", len(judged))
    rel = [r["verdict"]["relevance"] for r in judged]
    print("relevance mean", round(statistics.mean(rel), 2), "dist", {k: rel.count(k) for k in range(1, 6)})
    lat = sorted(r["latency"] for r in ok)
    print("latency p50", lat[len(lat)//2], "p95", lat[int(len(lat)*0.95)-1] if lat else None)
    for r in judged:
        if not r["verdict"]["faithful"] or r["verdict"]["relevance"] <= 3:
            print("--", r["query"][:60], "|", r["explanation"], "|", r["verdict"])
    for r in rows:
        if not r["ok"]:
            print("FAIL", r["query"][:60], r.get("error"))

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fresh", action="store_true")
    asyncio.run(main(ap.parse_args().fresh))
