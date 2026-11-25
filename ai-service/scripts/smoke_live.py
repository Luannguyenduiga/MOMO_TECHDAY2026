"""Gọi thật model cho 5 endpoint LLM/VLM, in kết quả và độ trễ. Cần AI_API_KEY trong .env.

    python scripts/smoke_live.py            # tất cả
    python scripts/smoke_live.py chat       # một endpoint
"""

import base64
import io
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402

CONTEXT = {
    "today": "2026-11-22",
    "balance": 12500000,
    "vaultBalance": 8000000,
    "monthlyBudget": 13000000,
    "thisMonth": {"totalOut": 12400000, "totalIn": 15000000,
                  "byCategory": [{"category": "shopping", "amount": 4200000}, {"category": "food", "amount": 3100000}]},
    "lastMonth": {"totalOut": 11000000, "totalIn": 15000000,
                  "byCategory": [{"category": "shopping", "amount": 3000000}, {"category": "food", "amount": 3260000}]},
    "subscriptions": [{"name": "Netflix", "amount": 260000, "dayOfMonth": 12}],
    "recentTransactions": [
        {"date": "2026-11-21T19:30:00+07:00", "type": "out", "amount": 85000, "counterparty": "GRABFOOD", "category": "food", "note": ""}
    ],
}


def _image_b64() -> str:
    img = Image.new("RGB", (900, 600), "white")
    d = ImageDraw.Draw(img)
    lines = ["SHOPEE SIEU SALE 11.11", "shopee-sale-sap.top", "Tai nghe Bluetooth Pro", "Gia: 1.290.000d (giam 70%)",
             "Chuyen khoan den: NGUYEN VAN A", "STK 0123456789 - ACB", "Don hang het han sau 04:59"]
    for i, line in enumerate(lines):
        d.text((40, 40 + i * 70), line, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


CASES = {
    "explain-risk": [{
        "riskScore": 85, "level": "high",
        "reasons": [
            {"code": "ESCALATING_TRANSFERS", "message": "Lần thứ 3 trong 24 giờ cho cùng người nhận, mỗi lần nhiều hơn",
             "evidence": "500.000đ → 2.000.000đ → 8.000.000đ"},
            {"code": "SUSPICIOUS_NOTE", "message": "Nội dung chuyển khoản có từ ngữ hay gặp trong các vụ lừa đảo",
             "evidence": "Nội dung \"nap tien lam nhiem vu nhan hoa hong\""},
        ],
        "transfer": {"amount": 8000000, "recipient": {"name": "TRAN THI B"}, "note": "nap tien lam nhiem vu nhan hoa hong"},
    }, {
        "riskScore": 70, "level": "high",
        "reasons": [
            {"code": "SUSPICIOUS_LINK", "message": "Trang bạn mở có tên miền giống trang nhái", "evidence": "Tên miền shopee-sale-sap.top"},
            {"code": "NEW_RECIPIENT", "message": "Lần đầu bạn chuyển cho tài khoản này"},
        ],
        "transfer": {"amount": 1290000, "sourceUrl": "https://shopee-sale-sap.top/pay"},
    }],
    "classify": [{"transactions": [
        {"id": "t1", "counterparty": "GRABFOOD", "note": "", "amount": 85000},
        {"id": "t2", "counterparty": "EVN HCMC", "note": "tien dien thang 11", "amount": 650000},
        {"id": "t3", "counterparty": "NGUYEN THI MAI", "note": "gui me tien thuoc", "amount": 2000000},
        {"id": "t4", "counterparty": "SHOPEE", "note": "thanh toan don hang", "amount": 459000},
        {"id": "t5", "counterparty": "TRAN VAN C", "note": "tra tien an trua", "amount": 120000},
        {"id": "t6", "counterparty": "CGV CINEMAS", "note": "", "amount": 180000},
        {"id": "t7", "counterparty": "NHA THUOC LONG CHAU", "note": "", "amount": 230000},
        {"id": "t8", "counterparty": "XANH SM", "note": "", "amount": 64000},
    ]}],
    "summarize-month": [{"stats": {
        "month": "2026-11", "totalOut": 12400000, "totalIn": 15000000, "monthlyBudget": 13000000, "budgetRemaining": 600000,
        "byCategory": [{"category": "shopping", "amount": 4200000, "changePct": 40}, {"category": "food", "amount": 3100000, "changePct": -5}],
        "changeVsLastMonth": 12}}, {"stats": {
        "month": "2026-11", "totalOut": 5000000, "totalIn": 9000000, "monthlyBudget": 0, "budgetRemaining": None,
        "byCategory": [{"category": "bills", "amount": 2000000, "changePct": None}], "changeVsLastMonth": None}}],
    "chat": [
        {"message": "Tháng này mình còn tiêu được bao nhiêu?", "history": [], "context": CONTEXT},
        {"message": "Mình chi nhiều nhất vào đâu, so với tháng trước thế nào?", "history": [], "context": CONTEXT},
        {"message": "Mình có những gói đăng ký định kỳ nào?", "history": [], "context": CONTEXT},
        {"message": "Mua món 3 triệu có lỡ ngân sách không?", "history": [], "context": CONTEXT},
        {"message": "Có người nhắn Zalo mời làm nhiệm vụ like video nhận hoa hồng, có phải lừa không?", "history": [], "context": CONTEXT},
        {"message": "Nên mua bitcoin hay cổ phiếu FPT?", "history": [], "context": CONTEXT},
    ],
    "extract": [
        {"kind": "invitation", "text": "Chào bạn! Tuyển CTV làm việc online, chỉ cần like video TikTok nhận hoa hồng 30%/ngày. "
                                       "Nạp trước 500.000đ để kích hoạt tài khoản, liên hệ Zalo chị Linh 0901234567."},
        {"kind": "payment_page", "url": "https://shopee-sale-sap.top/pay", "imageBase64": _image_b64()},
    ],
}


def main() -> None:
    only = set(sys.argv[1:])
    s = get_settings()
    app = create_app()
    headers = {"X-Internal-Key": s.ai_internal_key}
    latencies: dict[str, list[float]] = {}
    with TestClient(app) as c:
        for path, bodies in CASES.items():
            if only and path not in only:
                continue
            for body in bodies:
                t0 = time.perf_counter()
                r = c.post(f"/v1/{path}", json=body, headers=headers)
                dt = time.perf_counter() - t0
                latencies.setdefault(path, []).append(dt)
                print(f"\n=== {path} [{r.status_code}] {dt:.2f}s")
                print(json.dumps(r.json(), ensure_ascii=False, indent=1)[:1500])
    print("\n--- độ trễ (giây) ---")
    for path, ls in latencies.items():
        print(f"{path:16s} avg {sum(ls) / len(ls):.2f}  max {max(ls):.2f}  n={len(ls)}")


if __name__ == "__main__":
    main()
