"""5 endpoint gọi LLM/VLM, chạy với model giả (không gọi mạng)."""

import base64
import io
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.rag.search import ScamIndex
from tests.fakes import TEST_KEY, FakeChat, FakeEmbedder, make_llm, make_settings

H = {"X-Internal-Key": TEST_KEY}

SCAMS = [
    {
        "id": "scam_task",
        "title": "Lừa làm nhiệm vụ nhận hoa hồng",
        "signs": ["Yêu cầu nạp tiền để nhận nhiệm vụ lớn hơn"],
        "whatToDo": ["Dừng chuyển tiền"],
        "keywords": ["nhiem vu", "hoa hong", "nap tien"],
        "source": "Bộ Công an",
        "url": None,
    },
]


def _client(outputs, *, embedder=None):
    fake = FakeChat(outputs)
    llm = make_llm(fake, embedder=embedder or FakeEmbedder(RuntimeError("no network")))
    app = create_app(settings=make_settings(), llm=llm, rag=ScamIndex(SCAMS))
    return TestClient(app), fake


def j(obj) -> str:
    return json.dumps(obj, ensure_ascii=False)


# ---------- explain-risk ----------

RISK_BODY = {
    "riskScore": 85,
    "level": "high",
    "reasons": [
        {"code": "ESCALATING_TRANSFERS", "message": "Lần thứ 3 trong 24 giờ", "evidence": "500.000đ → 2.000.000đ → 8.000.000đ"},
        {"code": "SUSPICIOUS_NOTE", "message": "Nội dung đáng ngờ", "evidence": 'Nội dung "nap tien nhiem vu hoa hong"'},
    ],
    "transfer": {"amount": 8000000, "note": "nap tien nhiem vu hoa hong"},
}


def test_explain_risk_attaches_scam_match_and_returns_explanation():
    c, fake = _client([j({"explanation": "Bạn đã chuyển 500.000đ → 2.000.000đ → 8.000.000đ. Bạn thử dừng lại nhé."})])
    res = c.post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 200
    body = res.json()
    assert body["scamMatch"]["id"] == "scam_task"
    assert "8.000.000đ" in body["explanation"]
    # Chỉ một tin system (prompt + schema gộp lại)
    roles = [m["role"] for m in fake.calls[0]["messages"]]
    assert roles.count("system") == 1
    assert fake.calls[0]["max_tokens"] == 200


def test_explain_risk_regenerates_when_number_is_made_up():
    c, fake = _client([
        j({"explanation": "Bạn đã mất 50.000.000đ rồi."}),
        j({"explanation": "Khoản 8.000.000đ này đáng ngờ. Bạn thử hỏi người thân nhé."}),
    ])
    res = c.post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 200
    assert len(fake.calls) == 2


def test_explain_risk_502_when_still_wrong_after_retry():
    bad = j({"explanation": "Người này là kẻ lừa đảo."})
    c, _ = _client([bad, bad])
    res = c.post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 502


def test_explain_risk_omits_scam_match_when_nothing_matches():
    c, _ = _client([j({"explanation": "Đây là lần đầu bạn chuyển cho tài khoản này. Bạn kiểm tra lại nhé."})])
    body = {"riskScore": 15, "level": "low", "reasons": [{"code": "NEW_RECIPIENT", "message": "Lần đầu bạn chuyển"}]}
    res = c.post("/v1/explain-risk", json=body, headers=H)
    assert res.status_code == 200
    assert "scamMatch" not in res.json()


def test_explain_risk_sends_what_to_do_of_matched_scam_to_model():
    c, fake = _client([j({"explanation": "Khoản 8.000.000đ này đáng ngờ. Bạn nên dừng chuyển tiền nhé."})])
    res = c.post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 200
    user_msg = fake.calls[0]["messages"][-1]["content"]
    assert "Dừng chuyển tiền" in user_msg  # whatToDo của scam_task


def _embed_client(cosine: float):
    """Kho 1 thủ đoạn, vector [1, 0]; câu hỏi có cosine = `cosine` với thủ đoạn đó."""
    fake = FakeChat([j({"explanation": "Khoản 8.000.000đ này đáng ngờ. Bạn nên dừng lại nhé."})])
    q = [cosine, (1 - cosine**2) ** 0.5]
    llm = make_llm(fake, embedder=FakeEmbedder([q]))
    app = create_app(settings=make_settings(), llm=llm, rag=ScamIndex(SCAMS, np.array([[1.0, 0.0]])))
    return TestClient(app)


def test_explain_risk_embedding_below_threshold_attaches_no_scam():
    # Câu bình thường ("đóng học phí cho con") đạt ~0,70 với embedding: không được gắn thủ đoạn
    res = _embed_client(0.70).post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 200
    assert "scamMatch" not in res.json()


def test_explain_risk_embedding_above_threshold_attaches_scam():
    res = _embed_client(0.80).post("/v1/explain-risk", json=RISK_BODY, headers=H)
    assert res.status_code == 200
    assert res.json()["scamMatch"]["id"] == "scam_task"


# ---------- classify ----------


def test_classify_coerces_unknown_category_and_fills_missing_ids():
    out = {"results": [
        {"id": "a", "category": "food", "confidence": 0.95},
        {"id": "b", "category": "crypto", "confidence": 0.9},
        {"id": "zzz", "category": "food", "confidence": 1},
    ]}
    c, _ = _client([j(out)])
    body = {"transactions": [
        {"id": "a", "counterparty": "GRABFOOD", "note": "", "amount": 85000},
        {"id": "b", "counterparty": "X", "note": "", "amount": 1},
        {"id": "c", "counterparty": "Y", "note": "", "amount": 2},
    ]}
    res = c.post("/v1/classify", json=body, headers=H)
    assert res.status_code == 200
    results = res.json()["results"]
    assert [r["id"] for r in results] == ["a", "b", "c"]
    assert results[0] == {"id": "a", "category": "food", "confidence": 0.95}
    assert results[1]["category"] == "other" and results[1]["confidence"] <= 0.3
    assert results[2] == {"id": "c", "category": "other", "confidence": 0.0}


def _client_with_local(primary_outputs, local_outputs):
    primary, local = FakeChat(primary_outputs), FakeChat(local_outputs)
    llm = make_llm(primary, fallback=local, embedder=FakeEmbedder(RuntimeError("no network")))
    app = create_app(settings=make_settings(), llm=llm, rag=ScamIndex(SCAMS))
    return TestClient(app), local


def test_classify_falls_back_to_local_model_when_gemini_down():
    out = {"results": [{"id": "a", "category": "food", "confidence": 0.9}]}
    c, local = _client_with_local([RuntimeError("429")], [j(out)])
    body = {"transactions": [{"id": "a", "counterparty": "GRABFOOD", "note": "", "amount": 85000}]}
    res = c.post("/v1/classify", json=body, headers=H)
    assert res.status_code == 200
    assert res.json()["results"][0]["category"] == "food"
    assert len(local.calls) == 1


def test_other_endpoints_never_use_local_model():
    c, local = _client_with_local([RuntimeError("429")], [j({"summary": "x"})])
    res = c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    assert res.status_code == 502
    assert local.calls == []


def test_classify_rejects_more_than_50():
    c, _ = _client([])
    body = {"transactions": [{"id": str(i), "counterparty": "x", "note": "", "amount": 1} for i in range(51)]}
    assert c.post("/v1/classify", json=body, headers=H).status_code == 400


# ---------- summarize-month ----------

STATS = {
    "month": "2026-11", "totalOut": 12400000, "totalIn": 15000000, "monthlyBudget": 13000000,
    "budgetRemaining": 600000, "changeVsLastMonth": 12,
    "byCategory": [{"category": "shopping", "amount": 4200000, "changePct": 40}],
}


def test_summarize_month_ok():
    summary = "Tháng 11 bạn chi 12.400.000đ, tăng 12%. Mua sắm tăng 40%. Bạn còn 600.000đ trong ngân sách."
    c, fake = _client([j({"summary": summary})])
    res = c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    assert res.status_code == 200
    assert res.json() == {"summary": summary}
    assert "mua sắm" in fake.calls[0]["messages"][1]["content"]


def test_summarize_month_rejects_budget_talk_without_budget():
    stats = {**STATS, "monthlyBudget": 0, "budgetRemaining": None}
    c, fake = _client([
        j({"summary": "Bạn chi 12.400.000đ. Bạn còn trong ngân sách."}),
        j({"summary": "Bạn chi 12.400.000đ, tăng 12%. Mua sắm tăng 40%."}),
    ])
    res = c.post("/v1/summarize-month", json={"stats": stats}, headers=H)
    assert res.status_code == 200
    assert len(fake.calls) == 2


def test_summarize_month_502_on_made_up_numbers_twice():
    bad = j({"summary": "Bạn chi 99.000.000đ. Hết tiền rồi."})
    c, _ = _client([bad, bad])
    assert c.post("/v1/summarize-month", json={"stats": STATS}, headers=H).status_code == 502


# ---------- chat ----------

CONTEXT = {"monthlyBudget": 13000000, "thisMonth": {"totalOut": 12400000}}


def test_chat_allows_simple_arithmetic_on_context():
    c, _ = _client([j({"reply": "Bạn còn 600.000đ (13.000.000đ trừ 12.400.000đ).", "usedScamIds": []})])
    res = c.post("/v1/chat", json={"message": "Còn tiêu được bao nhiêu?", "history": [], "context": CONTEXT}, headers=H)
    assert res.status_code == 200
    assert res.json() == {"reply": "Bạn còn 600.000đ (13.000.000đ trừ 12.400.000đ)."}


def test_chat_scam_question_appends_source_from_rag():
    c, fake = _client([j({"reply": "Đây giống kiểu lừa làm nhiệm vụ. Bạn đừng nạp tiền nhé.", "usedScamIds": ["scam_task"]})])
    msg = "Có người mời làm nhiệm vụ nhận hoa hồng, có phải lừa không?"
    res = c.post("/v1/chat", json={"message": msg, "history": [], "context": {}}, headers=H)
    assert res.status_code == 200
    assert res.json()["reply"].endswith("(Nguồn: Bộ Công an)")
    assert "scam_task" in fake.calls[0]["messages"][1]["content"]


def test_chat_sends_category_names_in_vietnamese():
    c, fake = _client([j({"reply": "Bạn chi nhiều nhất cho mua sắm.", "usedScamIds": []})])
    ctx = {"thisMonth": {"byCategory": [{"category": "shopping", "amount": 4200000}]},
           "recentTransactions": [{"category": "food", "note": "food court"}]}
    res = c.post("/v1/chat", json={"message": "Chi nhiều nhất vào đâu?", "history": [], "context": ctx}, headers=H)
    assert res.status_code == 200
    data = fake.calls[0]["messages"][1]["content"]
    assert '"category":"mua sắm"' in data and '"category":"ăn uống"' in data
    assert '"shopping"' not in data
    assert "food court" in data  # chỉ đổi trường category, không đụng nội dung khác


def test_chat_accepts_plain_text_reply_from_model():
    c, fake = _client(["Đây là dấu hiệu lừa đảo. Bạn đừng chuyển tiền nhé."])
    history = [{"role": "user", "content": "chào"}, {"role": "assistant", "content": "Chào bạn, mình giúp gì được?"}]
    res = c.post("/v1/chat", json={"message": "Bên kia bảo chuyển 10tr làm visa", "history": history,
                                   "context": {}}, headers=H)
    assert res.status_code == 200
    assert res.json()["reply"] == "Đây là dấu hiệu lừa đảo. Bạn đừng chuyển tiền nhé."
    assert len(fake.calls) == 1


def test_chat_plain_text_reply_still_checked_for_made_up_numbers():
    c, fake = _client(["Bạn còn 999.000đ.", "Bạn còn 999.000đ."])
    res = c.post("/v1/chat", json={"message": "Còn bao nhiêu?", "history": [], "context": {}}, headers=H)
    assert res.status_code == 502
    assert len(fake.calls) == 2


def test_chat_sends_assistant_history_as_json():
    c, fake = _client([j({"reply": "Ok.", "usedScamIds": []})])
    history = [{"role": "user", "content": "chào"}, {"role": "assistant", "content": "Chào bạn."}]
    c.post("/v1/chat", json={"message": "Chi tiêu ra sao?", "history": history, "context": {}}, headers=H)
    msgs = fake.calls[0]["messages"]
    assert {"role": "assistant", "content": '{"reply":"Chào bạn.","usedScamIds":[]}'} in msgs
    assert {"role": "user", "content": "chào"} in msgs


def test_chat_ignores_unknown_scam_ids_and_keeps_last_6_turns():
    c, fake = _client([j({"reply": "Mình chưa có dữ liệu về khoản này.", "usedScamIds": ["made_up"]})])
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"lượt {i}"} for i in range(10)]
    res = c.post("/v1/chat", json={"message": "Chi tiêu ra sao?", "history": history, "context": {}}, headers=H)
    assert res.json()["reply"] == "Mình chưa có dữ liệu về khoản này."
    contents = [m["content"] for m in fake.calls[0]["messages"]]
    assert "lượt 3" not in contents and "lượt 4" in contents


# ---------- extract ----------


def _png_b64(size=(2000, 1000)) -> str:
    buf = io.BytesIO()
    Image.new("RGB", size, "white").save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def test_extract_text_only_uses_text_model_and_drops_made_up_amount():
    out = {"kind": "invitation", "merchantName": "Chị Linh", "amount": "9.999.000đ", "recipient": None,
           "claims": ["lãi 30%/ngày"]}
    c, fake = _client([j(out)])
    text = "Like video nhận hoa hồng 30%/ngày, nạp trước 500.000đ để kích hoạt."
    res = c.post("/v1/extract", json={"kind": "invitation", "text": text}, headers=H)
    assert res.status_code == 200
    body = res.json()
    assert body["kind"] == "invitation" and body["amount"] is None
    assert fake.calls[0]["model"] == "fake-text"


def test_extract_payment_page_with_image_uses_vision_and_resizes():
    out = {"kind": "payment_page", "merchantName": "Shop", "domain": None, "amount": 1290000,
           "recipient": None, "redFlags": ["Tên miền lạ"]}
    c, fake = _client([j(out)])
    body = {"kind": "payment_page", "imageBase64": _png_b64(), "url": "https://www.shopee-sale.top/pay",
            "text": "Đơn hàng của bạn, thanh toán ngay"}
    res = c.post("/v1/extract", json=body, headers=H)
    assert res.status_code == 200
    assert res.json()["domain"] == "shopee-sale.top"
    call = fake.calls[0]
    assert call["model"] == "fake-vision"
    image_url = call["messages"][1]["content"][1]["image_url"]["url"]
    sent = Image.open(io.BytesIO(base64.b64decode(image_url.split(",", 1)[1])))
    assert max(sent.size) == 1280


def test_extract_payment_page_text_only_returns_summary():
    out = {"kind": "payment_page", "merchantName": "Vietcombank", "domain": None, "amount": None,
           "recipient": None, "redFlags": ["Đòi nhập OTP"],
           "summary": "  Trang đăng nhập tự nhận là   Vietcombank, yêu cầu nhập OTP.  "}
    c, fake = _client([j(out)])
    body = {"kind": "payment_page", "url": "https://vcb-xacthuc.top/login",
            "text": "Đường đi của link: https://bit.ly/x → https://vcb-xacthuc.top/login\nĐăng nhập Vietcombank"}
    res = c.post("/v1/extract", json=body, headers=H)
    assert res.status_code == 200
    data = res.json()
    assert data["summary"] == "Trang đăng nhập tự nhận là Vietcombank, yêu cầu nhập OTP."
    assert data["domain"] == "vcb-xacthuc.top"
    assert fake.calls[0]["model"] == "fake-text"  # chỉ có chữ → không gọi model đọc ảnh


def test_extract_payment_page_summary_optional_and_truncated():
    long = "Trang " + "rất dài " * 100
    c, _ = _client([j({"kind": "payment_page", "summary": long}), j({"kind": "payment_page", "summary": ""})])
    body = {"kind": "payment_page", "url": "https://a.example", "text": "Nội dung trang đủ dài để đọc chữ"}
    first = c.post("/v1/extract", json=body, headers=H).json()
    assert len(first["summary"]) <= 300 and first["summary"].endswith("...")
    assert c.post("/v1/extract", json=body, headers=H).json()["summary"] is None


def test_extract_image_returns_text_and_links_cleaned():
    out = {"kind": "invitation", "merchantName": "ACB", "claims": [],
           "text": "Chung toi phat hien tai\n khoan cua ban   dang tieu dung o nuoc ngoai " + "x" * 3000,
           "links": ["https://v-acb.com", "https://v-acb.com", "", 123, "bit.ly/a", "b.top", "c.top", "d.top", "e.top"]}
    c, fake = _client([j(out)])
    res = c.post("/v1/extract", json={"kind": "invitation", "imageBase64": _png_b64()}, headers=H)
    assert res.status_code == 200
    data = res.json()
    assert data["text"].startswith("Chung toi phat hien tai khoan cua ban dang tieu dung")
    assert len(data["text"]) == 1500
    assert data["links"] == ["https://v-acb.com", "bit.ly/a", "b.top", "c.top", "d.top"]
    assert fake.calls[0]["max_tokens"] == 900


def test_extract_transaction_history_normalises_type_and_amount():
    out = {"kind": "transaction_history", "transactions": [
        {"date": "2026-11-20", "amount": "-1.500.000", "type": "chi", "counterparty": "A", "note": None},
        {"date": "2026-11-21", "amount": 200000, "type": "nhận", "counterparty": "B", "note": "hoan tien"},
    ]}
    c, _ = _client([j(out)])
    res = c.post("/v1/extract", json={"kind": "transaction_history", "imageBase64": _png_b64((400, 300))}, headers=H)
    assert res.status_code == 200
    txs = res.json()["transactions"]
    assert txs[0]["amount"] == 1500000 and txs[0]["type"] == "out"
    assert txs[1]["type"] == "in"


def test_extract_requires_text_or_image():
    c, _ = _client([])
    assert c.post("/v1/extract", json={"kind": "invitation"}, headers=H).status_code == 400


def test_extract_bad_image_is_400():
    c, _ = _client([])
    res = c.post("/v1/extract", json={"kind": "payment_page", "imageBase64": "bm90IGFuIGltYWdl"}, headers=H)
    assert res.status_code == 400


@pytest.mark.parametrize("path", ["/v1/explain-risk", "/v1/classify", "/v1/extract", "/v1/summarize-month", "/v1/chat"])
def test_ai_endpoints_require_internal_key(path):
    c, _ = _client([])
    assert c.post(path, json={}).status_code == 401
