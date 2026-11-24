"""
Đo điểm RAG offline bằng keyword_search (không gọi embedding API).
Chạy: python scripts/eval_rag.py
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.rag.search import ScamIndex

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

TOP_KS = [1, 3, 5]

def recall_at_k(results, relevant, k):
    top = {m.id for m in results[:k]}
    return len(top & set(relevant)) / len(relevant)

def hit_at_k(results, relevant, k):
    return int(any(m.id in relevant for m in results[:k]))

def reciprocal_rank(results, relevant):
    for i, m in enumerate(results, 1):
        if m.id in relevant:
            return 1.0 / i
    return 0.0

def run():
    idx = ScamIndex.load("gemini-embedding-001")
    print(f"Corpus: {len(idx.scams)} scams | Vectors: {idx.vectors is not None} | Dim: {idx.dim}")
    print(f"Queries: {len(QUERIES)}\n")

    metrics = {k: {"recall": [], "hit": [], "rr": []} for k in TOP_KS}
    per_query = []

    for query, relevant in QUERIES:
        results = idx.keyword_search(query, top_k=max(TOP_KS))
        row = {"query": query[:60], "relevant": relevant, "top5": [m.id for m in results[:5]], "scores": [round(m.score,3) for m in results[:5]]}
        for k in TOP_KS:
            row[f"recall@{k}"] = round(recall_at_k(results, relevant, k), 3)
            row[f"hit@{k}"] = hit_at_k(results, relevant, k)
        row["mrr"] = round(reciprocal_rank(results, relevant), 3)
        per_query.append(row)
        for k in TOP_KS:
            metrics[k]["recall"].append(row[f"recall@{k}"])
            metrics[k]["hit"].append(row[f"hit@{k}"])
        metrics[1]["rr"].append(row["mrr"])

    n = len(QUERIES)
    print("=== Retrieval Metrics (keyword_search) ===")
    for k in TOP_KS:
        r = sum(metrics[k]["recall"]) / n
        h = sum(metrics[k]["hit"]) / n
        print(f"  Recall@{k}:  {r:.3f}  |  Hit@{k}:  {h:.3f}")
    mrr = sum(metrics[1]["rr"]) / n
    print(f"  MRR:        {mrr:.3f}")

    print("\n=== Per-query detail ===")
    for row in per_query:
        hit3 = row["hit@3"]
        flag = "OK" if hit3 else "MISS"
        print(f"  {flag} [{row['mrr']:.2f}] {row['query']}")
        if not hit3:
            print(f"       relevant={row['relevant']}")
            print(f"       got     ={row['top5']}")

    # Faithfulness proxy: score của kết quả đúng đầu tiên
    faith_scores = []
    for row in per_query:
        for i, rid in enumerate(row["top5"]):
            if rid in row["relevant"]:
                faith_scores.append(row["scores"][i])
                break
    avg_faith = sum(faith_scores) / len(faith_scores) if faith_scores else 0
    print(f"\n=== Faithfulness proxy (avg score of first correct match) ===")
    print(f"  {avg_faith:.3f}  (trên {len(faith_scores)}/{n} query có kết quả đúng trong top-5)")

    return per_query, metrics, mrr, avg_faith

if __name__ == "__main__":
    run()
