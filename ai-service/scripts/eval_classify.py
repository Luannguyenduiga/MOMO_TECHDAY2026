"""Chấm điểm /v1/classify trên data/finetune/classify_eval.jsonl cho nhiều model.

Mỗi mẫu eval là một lô 1–50 giao dịch kèm đáp án. Script gửi đúng system prompt + user của mẫu
(giống lúc train và giống LLMClient.chat_json), so kết quả với đáp án.

Kết quả thô lưu theo từng mẫu ở data/finetune/eval_results/<tên>.jsonl, chạy lại sẽ bỏ qua mẫu đã có
(dừng giữa chừng không mất). Bảng tổng hợp in ra dạng Markdown để dán vào FINETUNE_REPORT.md.

    # Model trên máy qua Ollama (API gốc, đặt được num_ctx)
    python scripts/eval_classify.py ollama khoanda-classify --limit 20
    python scripts/eval_classify.py ollama qwen3:4b-instruct-2507-q4_K_M --name qwen3-base
    # Gemini theo .env (AI_API_KEY, AI_MODEL_TEXT); giãn nhịp để không vượt quota free
    python scripts/eval_classify.py gemini --limit 200 --rpm 12
    # Chỉ in bảng từ các file kết quả đã có
    python scripts/eval_classify.py report
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import statistics
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))
sys.path.insert(0, str(SERVICE_DIR / "scripts"))

from app.llm.client import parse_json_output  # noqa: E402
from app.schemas import CATEGORIES  # noqa: E402
from app.services.classify import MAX_TOKENS, _ClassifyOut  # noqa: E402
from build_classify_data import EVAL_ONLY_MERCHANTS, TEN  # noqa: E402

EVAL_PATH = SERVICE_DIR / "data" / "finetune" / "classify_eval.jsonl"
OUT_DIR = SERVICE_DIR / "data" / "finetune" / "eval_results"
BUCKETS = [(1, 5), (6, 10), (11, 20), (21, 50)]

HELD_MERCHANTS = [m[0].lower() for pool in EVAL_ONLY_MERCHANTS.values() for m in pool]


def _held_person_names() -> set[str]:
    # Tái tạo đúng như build_classify_data.main(): rng = Random(seed=42), eval_ten = sample(TEN, 6)
    import random

    return {t.lower() for t in random.Random(42).sample(TEN, 6)}


HELD_PERSONS = _held_person_names()


# ---------- dữ liệu ----------


def load_samples(limit: int | None, max_batch: int | None) -> list[dict[str, Any]]:
    samples = []
    with EVAL_PATH.open(encoding="utf-8") as f:
        for idx, line in enumerate(f):
            conv = json.loads(line)["conversations"]
            system, user, assistant = conv[0]["content"], conv[1]["content"], conv[2]["content"]
            txs = json.loads(user.split("Giao dịch: ", 1)[1])
            expected = {r["id"]: r["category"] for r in json.loads(assistant)["results"]}
            if max_batch and len(txs) > max_batch:
                continue
            samples.append({"idx": idx, "system": system, "user": user, "txs": txs, "expected": expected})
    return samples[:limit] if limit else samples


def novelty(tx: dict[str, Any]) -> str | None:
    """'merchant' nếu là đơn vị chỉ có trong eval, 'person' nếu là tên người chưa thấy lúc train."""
    cp = (tx.get("counterparty") or "").lower()
    if any(m in cp for m in HELD_MERCHANTS):
        return "merchant"
    words = cp.split()
    if words and words[-1] in HELD_PERSONS:
        return "person"
    return None


# ---------- gọi model ----------


async def call_ollama(client, args, sample) -> tuple[str | None, dict[str, Any]]:
    payload = {
        "model": args.model,
        "messages": [{"role": "system", "content": sample["system"]}, {"role": "user", "content": sample["user"]}],
        "stream": False,
        "format": "json",  # giống response_format json_object khi đi qua API OpenAI của Ollama
        "options": {"temperature": 0, "num_ctx": args.num_ctx, "num_predict": MAX_TOKENS},
        "keep_alive": -1,
    }
    r = await client.post(f"{args.ollama_url}/api/chat", json=payload, timeout=args.timeout)
    r.raise_for_status()
    data = r.json()
    meta = {"prompt_tokens": data.get("prompt_eval_count"), "output_tokens": data.get("eval_count")}
    return data.get("message", {}).get("content"), meta


async def call_gemini(client, args, sample) -> tuple[str | None, dict[str, Any]]:
    extra: dict[str, Any] = {}
    if args.reasoning_effort:
        extra["reasoning_effort"] = args.reasoning_effort
    resp = await client.chat.completions.create(
        model=args.model,
        messages=[{"role": "system", "content": sample["system"]}, {"role": "user", "content": sample["user"]}],
        response_format={"type": "json_object"},
        max_tokens=MAX_TOKENS,
        temperature=0.0,
        timeout=args.timeout,
        **extra,
    )
    usage = resp.usage
    meta = {
        "prompt_tokens": getattr(usage, "prompt_tokens", None),
        "output_tokens": getattr(usage, "completion_tokens", None),
    }
    return (resp.choices[0].message.content if resp.choices else None), meta


def _lenient_items(raw: str | None) -> list[dict[str, Any]]:
    """Gỡ các lớp bọc hay gặp ở model chưa fine-tune, vd {"_ClassifyOut": {"results": [{"_Item": {...}}]}}.

    Chỉ dùng để đo "model hiểu nội dung tới đâu" khi sai định dạng; điểm chính vẫn chấm như lúc chạy thật.
    """
    try:
        data = json.loads(raw or "")
    except ValueError:
        m = re.search(r"\{.*\}", raw or "", re.S)
        try:
            data = json.loads(m.group(0)) if m else None
        except ValueError:
            data = None
    for _ in range(3):  # bóc tối đa 3 lớp {"Tên": {...}}
        if isinstance(data, dict) and "results" not in data and len(data) == 1:
            data = next(iter(data.values()))
    items = data.get("results") if isinstance(data, dict) else data
    out = []
    for it in items if isinstance(items, list) else []:
        if isinstance(it, dict) and "id" not in it and len(it) == 1:
            it = next(iter(it.values()))
        if isinstance(it, dict) and "id" in it and "category" in it:
            out.append(it)
    return out


def _to_pred(items: list[tuple[str, str]]) -> tuple[dict[str, str], int]:
    pred: dict[str, str] = {}
    invalid_cat = 0
    for item_id, category in items:
        if item_id in pred:
            continue
        cat = str(category).strip().lower()
        if cat not in CATEGORIES:
            invalid_cat += 1
            cat = "other"
        pred[item_id] = cat
    return pred, invalid_cat


def score(sample: dict[str, Any], raw: str | None) -> dict[str, Any]:
    """Chấm 1 mẫu theo cùng quy tắc app/services/classify.py (nhóm lạ → other, thiếu dòng → sai).

    `pred_lenient`: như trên nhưng gỡ lớp bọc sai định dạng trước (xem _lenient_items).
    """
    try:
        out = parse_json_output(raw, _ClassifyOut)
        valid = True
    except Exception:
        out, valid = None, False

    pred, invalid_cat = _to_pred([(i.id, i.category) for i in out.results] if out else [])
    lenient, _ = _to_pred([(str(i["id"]), i["category"]) for i in _lenient_items(raw)])

    rows = []
    for tx in sample["txs"]:
        rows.append(
            {
                "id": tx["id"],
                "gold": sample["expected"][tx["id"]],
                "pred": pred.get(tx["id"]),  # None = model bỏ sót
                "pred_lenient": pred.get(tx["id"]) or lenient.get(tx["id"]),
                "novel": novelty(tx),
            }
        )
    return {"json_valid": valid, "invalid_category": invalid_cat, "rows": rows}


async def run(args) -> None:
    samples = load_samples(args.limit, args.max_batch)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{args.name}.jsonl"
    done = set()
    if out_path.exists():
        with out_path.open(encoding="utf-8") as f:
            done = {json.loads(line)["idx"] for line in f if line.strip()}
    todo = [s for s in samples if s["idx"] not in done]
    print(f"{args.name}: {len(samples)} mẫu, đã có {len(samples) - len(todo)}, cần chạy {len(todo)}")

    if args.provider == "ollama":
        import httpx

        client = httpx.AsyncClient()
        call = call_ollama
    else:
        from openai import AsyncOpenAI

        from app.config import get_settings

        settings = get_settings()
        if not settings.ai_api_key:
            sys.exit("Thiếu AI_API_KEY trong ai-service/.env")
        args.model = args.model or settings.ai_model_text
        if args.reasoning_effort is None:
            args.reasoning_effort = settings.ai_reasoning_effort
        client = AsyncOpenAI(api_key=settings.ai_api_key, base_url=settings.ai_base_url, max_retries=2)
        call = call_gemini

    min_gap = 60.0 / args.rpm if args.rpm else 0.0
    last_start = 0.0
    with out_path.open("a", encoding="utf-8", newline="\n") as f:
        for i, s in enumerate(todo, 1):
            wait = last_start + min_gap - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            last_start = time.monotonic()
            t0 = time.perf_counter()
            error, raw, meta = None, None, {}
            try:
                raw, meta = await call(client, args, s)
            except Exception as exc:  # timeout, 429, mất mạng...
                error = f"{type(exc).__name__}: {str(exc)[:200]}"
            latency = time.perf_counter() - t0
            rec = {
                "idx": s["idx"],
                "model": args.model,
                "batch": len(s["txs"]),
                "latency_s": round(latency, 3),
                "error": error,
                **meta,
                **score(s, raw),
                "raw": raw if args.keep_raw else None,
            }
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            f.flush()
            if i % 10 == 0 or i == len(todo):
                print(f"  {i}/{len(todo)}  lô {len(s['txs']):>2}  {latency:5.1f}s  {'LỖI ' + error if error else ''}")

    if args.provider == "ollama":
        await client.aclose()


# ---------- tổng hợp ----------


def pct(a: int, b: int) -> str:
    return f"{100 * a / b:.1f}%" if b else "–"


def quantile(xs: list[float], q: float) -> float:
    if not xs:
        return float("nan")
    if len(xs) == 1:
        return xs[0]
    return statistics.quantiles(xs, n=100, method="inclusive")[int(q * 100) - 1]


def summarize(name: str, path: Path, only_idx: set[int] | None) -> dict[str, Any]:
    recs = [json.loads(line) for line in path.open(encoding="utf-8") if line.strip()]
    if only_idx is not None:
        recs = [r for r in recs if r["idx"] in only_idx]
    rows = [row for r in recs for row in r["rows"]]
    correct = sum(row["pred"] == row["gold"] for row in rows)
    # File cũ chưa có pred_lenient thì coi như bằng pred
    correct_lenient = sum(row.get("pred_lenient", row["pred"]) == row["gold"] for row in rows)
    missing = sum(row["pred"] is None for row in rows)

    novel: dict[str, list[bool]] = defaultdict(list)
    per_cat: dict[str, list[bool]] = defaultdict(list)
    confusion: Counter[tuple[str, str]] = Counter()
    for row in rows:
        ok = row["pred"] == row["gold"]
        per_cat[row["gold"]].append(ok)
        if row["novel"]:
            novel[row["novel"]].append(ok)
        if not ok:
            confusion[(row["gold"], row["pred"] or "(thiếu)")] += 1

    lat_by_bucket = {}
    for lo, hi in BUCKETS:
        xs = [r["latency_s"] for r in recs if lo <= r["batch"] <= hi and not r["error"]]
        acc_rows = [row for r in recs if lo <= r["batch"] <= hi for row in r["rows"]]
        lat_by_bucket[(lo, hi)] = {
            "n": len(xs),
            "p50": quantile(xs, 0.5),
            "p95": quantile(xs, 0.95),
            "acc": pct(sum(x["pred"] == x["gold"] for x in acc_rows), len(acc_rows)),
        }

    return {
        "name": name,
        "model": recs[0]["model"] if recs else "",
        "samples": len(recs),
        "tx": len(rows),
        "acc": pct(correct, len(rows)),
        "acc_lenient": pct(correct_lenient, len(rows)),
        "acc_merchant": pct(sum(novel["merchant"]), len(novel["merchant"])),
        "n_merchant": len(novel["merchant"]),
        "acc_person": pct(sum(novel["person"]), len(novel["person"])),
        "n_person": len(novel["person"]),
        "json_valid": pct(sum(r["json_valid"] for r in recs), len(recs)),
        "errors": sum(1 for r in recs if r["error"]),
        "missing": pct(missing, len(rows)),
        "invalid_cat": sum(r["invalid_category"] for r in recs),
        "per_cat": {c: pct(sum(v), len(v)) for c, v in sorted(per_cat.items())},
        "confusion": confusion.most_common(8),
        "lat": lat_by_bucket,
    }


def report(args) -> None:
    files = sorted(OUT_DIR.glob("*.jsonl"))
    if args.names:
        files = [p for p in files if p.stem in args.names]
    if not files:
        sys.exit(f"Chưa có kết quả trong {OUT_DIR}")

    only_idx = None
    if args.common:
        # So công bằng: chỉ lấy các mẫu mà mọi model đều đã chạy
        sets = [{json.loads(line)["idx"] for line in p.open(encoding="utf-8") if line.strip()} for p in files]
        only_idx = set.intersection(*sets)

    S = [summarize(p.stem, p, only_idx) for p in files]
    print("\n### Tổng quan\n")
    print(
        "| Model | Mẫu | Giao dịch | Đúng nhóm | Đúng nếu bỏ qua lỗi định dạng | Đơn vị lạ | Tên người lạ "
        "| JSON hợp lệ | Lỗi gọi | Bỏ sót dòng |"
    )
    print("|---|---|---|---|---|---|---|---|---|---|")
    for s in S:
        print(
            f"| {s['name']} | {s['samples']} | {s['tx']} | **{s['acc']}** | {s['acc_lenient']} | {s['acc_merchant']} ({s['n_merchant']}) "
            f"| {s['acc_person']} ({s['n_person']}) | {s['json_valid']} | {s['errors']} | {s['missing']} |"
        )

    print("\n### Theo kích thước lô (đúng nhóm · p50 / p95 giây)\n")
    print("| Model | " + " | ".join(f"{lo}–{hi}" for lo, hi in BUCKETS) + " |")
    print("|---|" + "---|" * len(BUCKETS))
    for s in S:
        cells = []
        for b in BUCKETS:
            v = s["lat"][b]
            cells.append(f"{v['acc']} · {v['p50']:.2f} / {v['p95']:.2f} (n={v['n']})" if v["n"] else "–")
        print(f"| {s['name']} | " + " | ".join(cells) + " |")

    cats = sorted({c for s in S for c in s["per_cat"]})
    print("\n### Đúng nhóm theo từng nhóm\n")
    print("| Model | " + " | ".join(cats) + " |")
    print("|---|" + "---|" * len(cats))
    for s in S:
        print(f"| {s['name']} | " + " | ".join(s["per_cat"].get(c, "–") for c in cats) + " |")

    print("\n### Nhầm nhiều nhất (đáp án → model trả)\n")
    for s in S:
        items = ", ".join(f"{g}→{p}: {n}" for (g, p), n in s["confusion"]) or "không có"
        print(f"- **{s['name']}**: {items}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    for prov in ("ollama", "gemini"):
        p = sub.add_parser(prov)
        if prov == "ollama":
            p.add_argument("model")
            p.add_argument("--ollama-url", default="http://localhost:11434")
            p.add_argument("--num-ctx", type=int, default=2048, help="giống Modelfile khi chạy thật")
        else:
            p.add_argument("--model", default=None, help="mặc định AI_MODEL_TEXT")
            p.add_argument("--reasoning-effort", default=None, help="mặc định AI_REASONING_EFFORT")
        p.add_argument("--name", default=None, help="tên file kết quả, mặc định theo tên model")
        p.add_argument("--limit", type=int, default=None)
        p.add_argument("--max-batch", type=int, default=None, help="bỏ các mẫu có lô lớn hơn")
        p.add_argument("--rpm", type=float, default=0, help="số lời gọi tối đa mỗi phút (0 = không giới hạn)")
        p.add_argument("--timeout", type=float, default=120)
        p.add_argument("--keep-raw", action="store_true", help="lưu nguyên văn output của model")
        p.set_defaults(provider=prov)

    r = sub.add_parser("report")
    r.add_argument("names", nargs="*", help="tên file kết quả (bỏ trống = tất cả)")
    r.add_argument("--common", action="store_true", help="chỉ tính các mẫu mà mọi model đều đã chạy")

    args = ap.parse_args()
    if args.cmd == "report":
        report(args)
        return
    if args.provider == "gemini" and args.model is None:
        from app.config import get_settings

        args.model = get_settings().ai_model_text
    args.name = args.name or re.sub(r"[^\w.-]+", "_", args.model)
    asyncio.run(run(args))


if __name__ == "__main__":
    main()
