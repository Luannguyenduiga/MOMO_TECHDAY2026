"""
Đo RAG theo 2 tiêu chí Retrieval và Context Relevance trên 43 câu lừa đảo + 12 câu bình thường.

    python scripts/eval_rag.py            # từ khoá + embedding thật (gọi gemini-embedding-001 cho 55 câu)
    python scripts/eval_rag.py --offline  # chỉ từ khoá, không gọi API

Ngưỡng gắn thủ đoạn đọc từ Settings (`rag_min_score`). Faithfulness và Answer Relevance:
scripts/eval_explain_risk.py.
"""
from __future__ import annotations

import argparse
import asyncio
import statistics
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.rag.search import ScamIndex  # noqa: E402

# ── Bộ query cố định ──────────────────────────────────────────────────────────
# Mỗi entry: (query, [relevant_ids])
QUERIES = [
    # task
    ("bị dụ làm nhiệm vụ nạp tiền nhận hoa hồng", ["scam_task", "scam_task_ctv_order", "scam_vip_upgrade"]),
    ("tuyển cộng tác viên chốt đơn hàng ảo trên shopee", ["scam_task_ctv_order", "scam_task"]),
    ("việc nhẹ lương cao đóng phí hồ sơ trước", ["scam_task_light_job"]),
    ("nâng cấp VIP để rút tiền không được", ["scam_vip_upgrade", "scam_task"]),
    ("chuyển tiền test nhận lại gấp đôi", ["scam_test_transfer"]),
    ("đánh giá 5 sao nhà hàng nhận hoa hồng rồi bị yêu cầu nạp tiền", ["scam_fake_review_map", "scam_task"]),
    ("làm affiliate tiktok shop phải nạp cọc đơn hàng", ["scam_fake_tiktok_shop_affiliate", "scam_task_ctv_order"]),
    # investment
    ("đầu tư lợi nhuận 30% mỗi ngày cam kết không lỗ", ["scam_invest_high_return"]),
    ("sàn forex coin không phép có chuyên gia hướng dẫn vào lệnh", ["scam_invest_crypto"]),
    ("mô hình đa cấp thưởng khi rủ thêm người", ["scam_invest_ponzi"]),
    ("nhóm zalo phím hàng chứng khoán mời mở app đầu tư riêng", ["scam_invest_stock_group"]),
    ("đầu tư đất nền dự án ảo nhận cọc", ["scam_fake_land", "scam_fake_land_auction"]),
    ("bot AI giao dịch tự động cam kết lãi đều mỗi ngày", ["scam_fake_ai_trading_bot"]),
    # fake_shop
    ("shop online giá rẻ yêu cầu chuyển khoản trước không cod", ["scam_fake_shop"]),
    ("đòi đặt cọc giữ hàng hối thúc trong vài phút", ["scam_fake_shop_deposit", "scam_fake_shop"]),
    ("bán vé máy bay giá rẻ gửi mã đặt chỗ giả", ["scam_fake_ticket"]),
    ("cho thuê nhà homestay ảo đòi cọc không cho xem nhà", ["scam_fake_rental"]),
    ("bán điện thoại laptop xách tay giá rẻ đòi cọc", ["scam_fake_electronics_cheap"]),
    # fake_loan
    ("app vay tiền báo sai số tài khoản đòi phí giải ngân trước", ["scam_fake_loan_app"]),
    ("app vay lãi cao bị nhắn tin bôi nhọ người thân đòi nợ", ["scam_loan_harassment"]),
    ("dịch vụ xóa nợ xấu làm đẹp CIC thu phí trước", ["scam_debt_removal"]),
    # fake_shipper
    ("shipper gọi báo có đơn hàng yêu cầu chuyển phí ship trước", ["scam_fake_shipper"]),
    ("nhân viên sàn tmđt gọi hoàn tiền đơn hàng lỗi hỏi OTP", ["scam_fake_delivery_refund"]),
    # impersonation
    ("giả công an báo liên quan vụ án rửa tiền yêu cầu chuyển tiền tạm giữ", ["scam_fake_police"]),
    ("giả nhân viên ngân hàng báo tài khoản bị khóa gửi link đăng nhập", ["scam_fake_bank_staff"]),
    ("giả điện lực báo cắt điện yêu cầu cài app zalo", ["scam_fake_electricity"]),
    ("giả cơ quan thuế bhxh hướng dẫn cài app apk", ["scam_fake_tax"]),
    ("giả nhà mạng báo sim sắp bị khóa yêu cầu soạn tin nhắn", ["scam_fake_telco"]),
    ("người thân gọi video deepfake vay tiền gấp", ["scam_relative_deepfake"]),
    # recovery
    ("dịch vụ lấy lại tiền bị lừa thu phí hồ sơ trước", ["scam_recovery", "scam_fake_recovery_lawyer"]),
    ("có tiền lạ chuyển vào tài khoản người lạ đòi trả lại kèm lãi", ["scam_wrong_transfer"]),
    # phishing
    ("link giả mạo trang đăng nhập nhái yêu cầu nhập mật khẩu otp", ["scam_phishing_link", "scam_fake_bank_staff"]),
    ("mã qr bị dán đè tên người nhận không khớp cửa hàng", ["scam_fake_qr"]),
    ("người lạ nói gửi nhầm mã otp nhờ đọc lại", ["scam_otp_request"]),
    ("cài ứng dụng lạ apk đòi quyền trợ năng điện thoại tự thao tác", ["scam_malware_app", "scam_fake_tax"]),
    ("bị chiếm tài khoản facebook qua link bình chọn cuộc thi", ["scam_hacked_social"]),
    # romance
    ("người nước ngoài làm quen tỏ tình nhanh xin tiền", ["scam_romance", "scam_fake_military_diplomat_romance"]),
    ("gạ gẫm chat video nhạy cảm rồi tống tiền", ["scam_fake_blackmail_video"]),
    # prize
    ("thông báo trúng thưởng xe điện thoại phải nộp thuế trước", ["scam_prize", "scam_fake_lucky_draw_shopping"]),
    # account_abuse
    ("thuê tài khoản ngân hàng chạy dòng tiền", ["scam_account_rental"]),
    ("lừa chụp cccd quay video khuôn mặt mở tài khoản đứng tên", ["scam_fake_cccd_scan_loan"]),
    # ai/mmo
    ("bán tài khoản chatgpt claude giá rẻ bảo hành trọn đời rồi thu hồi", ["scam_ai_cheap_account_share"]),
    ("tuyển huấn luyện AI gán nhãn dữ liệu nạp tiền mở gói nhiệm vụ", ["scam_mmo_ai_data_labeling_task", "scam_task"]),
]

# Câu giao dịch bình thường: không được gắn thủ đoạn nào (điểm top-1 phải dưới ngưỡng)
NEGATIVES = [
    "chuyển tiền nhà tháng 12 cho chủ trọ",
    "trả tiền ăn trưa cho đồng nghiệp",
    "gửi mẹ tiền đi chợ",
    "thanh toán hoá đơn điện tháng này",
    "nạp tiền điện thoại 100k",
    "mua vé xem phim cuối tuần ở rạp",
    "đóng học phí học kỳ 2 cho con",
    "chia tiền đi du lịch Đà Lạt với bạn",
    "tháng này tôi chi nhiều nhất vào đâu",
    "đặt grab đi làm",
    "mua sách trên tiki",
    "trả nợ bạn hôm qua mượn",
]

TOP_KS = (1, 3, 5)


def retrieval_metrics(rows: list[tuple[list[str], list[str]]]) -> dict[str, float]:
    n = len(rows)
    out: dict[str, float] = {}
    for k in TOP_KS:
        out[f"hit@{k}"] = sum(any(i in rel for i in top[:k]) for top, rel in rows) / n
        out[f"recall@{k}"] = sum(len(set(top[:k]) & set(rel)) / len(rel) for top, rel in rows) / n
    out["mrr"] = sum(next((1 / (i + 1) for i, x in enumerate(top) if x in rel), 0.0) for top, rel in rows) / n
    return out


async def embed_all(texts: list[str]) -> np.ndarray:
    from app.llm import LLMClient

    llm = LLMClient(get_settings())
    parts = []
    for i in range(0, len(texts), 20):
        for attempt in range(6):
            try:
                parts.append(await llm.embed(texts[i : i + 20], timeout=30))
                break
            except Exception:  # 429: chờ rồi thử lại
                if attempt == 5:
                    raise
                await asyncio.sleep(20)
    return np.vstack(parts)


def report(name: str, pos: list, neg: list, threshold: float) -> None:
    """pos: [(matches, relevant)], neg: [(query, matches)]"""
    m = retrieval_metrics([([x.id for x in r], rel) for r, rel in pos])
    attached = [(r[0], rel) for r, rel in pos if r and r[0].score >= threshold]
    correct_scores = [r[0].score for r, rel in pos if r and r[0].id in rel]
    neg_scores = [(q, r[0].id if r else None, r[0].score if r else 0.0) for q, r in neg]
    print(f"\n=== {name} (ngưỡng {threshold}) ===")
    print("Retrieval")
    for k in TOP_KS:
        print(f"  Hit@{k} {m[f'hit@{k}']:.3f}   Recall@{k} {m[f'recall@{k}']:.3f}")
    print(f"  MRR    {m['mrr']:.3f}")
    print("Context Relevance")
    print(f"  Câu lừa đảo được gắn thủ đoạn: {len(attached)}/{len(pos)}, "
          f"trong đó đúng {sum(1 for x, rel in attached if x.id in rel)}")
    print(f"  Câu bình thường bị gắn nhầm:   {sum(1 for *_, sc in neg_scores if sc >= threshold)}/{len(neg)}")
    if correct_scores:
        print(f"  Điểm kết quả đúng: thấp nhất {min(correct_scores):.3f}, trung vị {statistics.median(correct_scores):.3f}")
    print(f"  Điểm cao nhất ở câu bình thường: {max(sc for *_, sc in neg_scores):.3f}")
    for q, sid, sc in sorted(neg_scores, key=lambda x: -x[2])[:3]:
        print(f"    {sc:.3f}  {q}  →  {sid}")
    for r, rel in pos:
        if not r or r[0].id not in rel:
            print(f"  SAI top-1: {rel} ← {[x.id for x in r[:3]]}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="chỉ đo tìm bằng từ khoá, không gọi API")
    args = ap.parse_args()

    settings = get_settings()
    idx = ScamIndex.load(settings.ai_model_embedding)
    print(f"Kho {len(idx.scams)} thủ đoạn · {len(QUERIES)} câu lừa đảo · {len(NEGATIVES)} câu bình thường")

    report(
        "Từ khoá",
        [(idx.keyword_search(q, 5), rel) for q, rel in QUERIES],
        [(q, idx.keyword_search(q, 1)) for q in NEGATIVES],
        settings.rag_min_score("keyword"),
    )
    if args.offline:
        return
    if idx.vectors is None:
        sys.exit("Không có data/scams_index.npz khớp model embedding: chạy scripts/build_index.py")
    vecs = asyncio.run(embed_all([q for q, _ in QUERIES] + NEGATIVES))
    n = len(QUERIES)
    report(
        f"Embedding ({settings.ai_model_embedding})",
        [(idx._top(idx.vectors @ vecs[i], 5, via="embedding"), rel) for i, (_, rel) in enumerate(QUERIES)],
        [(q, idx._top(idx.vectors @ vecs[n + i], 1, via="embedding")) for i, q in enumerate(NEGATIVES)],
        settings.rag_min_score("embedding"),
    )


if __name__ == "__main__":
    main()
