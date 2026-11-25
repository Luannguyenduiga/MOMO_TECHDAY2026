# Kế hoạch AI service (FastAPI) – 2 ngày

Mục tiêu: cuối ngày 2 có đủ 7 endpoint nội bộ trong phần "API nội bộ" của [docs/API.md](../../docs/API.md), chạy trong Docker cạnh backend. **Mỗi lời gọi phải trả về dưới 4 giây** (backend cắt ở 4 giây).

AI service không chặn việc của backend: backend đã có lời giải thích dự phòng, nên hai bên làm song song được. Bên AI chỉ cần giữ đúng định dạng đầu vào và đầu ra đã thống nhất.

Nguyên tắc (nhắc lại từ [README](../README.md)):
- Đầu ra luôn là JSON có cấu trúc, kiểm bằng Pydantic. Sai định dạng thì thử lại 1 lần, vẫn sai thì trả HTTP 502 để backend dùng dự phòng.
- **Không tự tạo con số tài chính.** Chỉ diễn giải số liệu backend gửi sang.
- Mỗi kết quả RAG phải kèm `source`.
- Ảnh chỉ xử lý trong bộ nhớ, không ghi xuống đĩa, không ghi log nội dung ảnh.

---

## Ngày 1 – Khung dịch vụ, RAG, giải thích rủi ro, phân loại

### Sáng: khung dự án
- [ ] `requirements.txt`: `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `openai`, `numpy`, `python-multipart`, `httpx`, `pytest`.
- [ ] `app/main.py`: middleware kiểm `X-Internal-Key` (trừ `/health`), `GET /health`.
- [ ] `app/config.py`: đọc `.env` (`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL_*`, `FALLBACK_*`).
- [ ] `app/llm.py`:
  - `chat_json(prompt, schema)`: gọi model với `response_format` JSON, parse bằng Pydantic, thử lại 1 lần.
  - Timeout riêng cho mỗi lời gọi model là 3 giây (chừa khoảng 1 giây cho mạng). Quá hạn thì chuyển sang `FALLBACK_*` nếu còn thời gian.
  - `embed(texts)`: gọi model embedding.
- [ ] `app/schemas.py`: `RiskReason`, `ScamMatch`, request/response của từng endpoint, đúng tên trường trong `docs/API.md`.
- [ ] `Dockerfile` (python:3.11-slim, chạy `uvicorn` ở cổng 8000).
- [ ] **Chọn model sớm:** đã thống nhất dùng **Gemini** (API tương thích OpenAI, xem `.env.example`) cho chữ và ảnh; **Ollama trên máy** (RTX 3050 4GB) cho embedding `bge-m3` và làm dự phòng `qwen2.5:3b`. Đo độ trễ Gemini flash cho từng tác vụ và ghi vào cuối file này.
  - Embedding dùng `AI_EMBEDDING_BASE_URL` riêng (mặc định Ollama). Chốt model từ đầu, đổi model phải chạy lại `build_index.py`.
  - Giới hạn độ dài, `max_tokens`, phạm vi chatbot và bước kiểm con số: theo mục **"Giới hạn đầu ra AI"** trong [API.md](../../server/docs_server/API.md).

### Sáng: kho thủ đoạn và RAG
- [ ] `data/scams.json`, khoảng 50 mục. Mỗi mục gồm `id`, `title`, `signs[]`, `howItWorks`, `whatToDo[]`, `source`, `url`. Nguồn: cảnh báo của Bộ Công an, Ngân hàng Nhà nước, các ngân hàng. Bắt buộc có các nhóm: làm nhiệm vụ nhận hoa hồng, đầu tư lợi nhuận cao, shop giả, app vay giả, giả shipper, giả công an hoặc ngân hàng, "lấy lại tiền bị lừa".
- [ ] `scripts/build_index.py`: embed `title + signs + howItWorks` rồi lưu ra `data/scams_index.npz`.
- [ ] `POST /v1/rag/search { query, topK }`: embed câu hỏi → cosine bằng numpy → trả `matches` kèm `score`. Nạp index một lần lúc khởi động.
- [ ] Gọi embedding lỗi thì **dự phòng bằng tìm từ khoá** trên `signs`.

### Chiều: giải thích rủi ro
- [ ] `POST /v1/explain-risk`:
  1. Ghép `reasons` và `transfer.note` thành câu truy vấn, gọi RAG nội bộ (không qua HTTP) lấy top 1.
  2. Có `score` ≥ ngưỡng (chỉnh khi thử, khởi điểm 0.55) thì gắn `scamMatch`.
  3. LLM viết 1–3 câu tiếng Việt, xưng "bạn", **chỉ dùng số liệu trong `reasons.evidence`**, không quy kết người nhận là lừa đảo, kết thúc bằng gợi ý hành động.
- [ ] `prompts/explain_risk.md` kèm 3 ví dụ mẫu (few-shot) theo 3 kịch bản demo.

### Chiều: phân loại giao dịch
- [ ] `POST /v1/classify`: gửi cả lô (tối đa 50 giao dịch) trong một lời gọi. Chỉ trả về một trong 9 nhóm `food · shopping · bills · transport · family · entertainment · health · transfer · other`, kèm `confidence`. Nhóm lạ thì ép về `other`.

**Xong ngày 1:** backend gọi được `/v1/explain-risk`, `/v1/rag/search`, `/v1/classify` (kịch bản B chạy với `aiUsed: true`).

---

## Ngày 2 – Đọc ảnh, tổng kết, trợ lý, kiểm chất lượng

### Sáng: đọc ảnh (F7, F1)
- [ ] `POST /v1/extract { kind, imageBase64?, url?, text? }`:
  - Có `text` (OCR từ Tesseract.js phía client) mà đủ thông tin thì **chỉ gọi LLM chữ** (rẻ hơn, nhanh hơn).
  - Chỉ gọi VLM khi có ảnh và `text` thiếu hoặc rỗng, hoặc khi `kind = payment_page` (cần nhìn logo nhái, đồng hồ đếm ngược giả, bố cục trang).
  - Kết quả theo `kind`:
    - `invitation`: `{ kind, merchantName, amount, recipient, claims[] }`
    - `payment_page`: `{ kind, merchantName, domain, amount, recipient, redFlags[] }`
    - `transaction_history`: `{ kind, transactions: [{ date, amount, type, counterparty, note }] }`
- [ ] Thu nhỏ ảnh về cạnh dài ≤ 1280px trước khi gửi VLM (dùng Pillow).
- [ ] Chuẩn bị 10 ảnh mẫu trong `tests/images/`: lời mời đầu tư, tin nhắn "làm nhiệm vụ", trang shop giả, ảnh lịch sử chuyển khoản, biên lai giả.

### Sáng: tổng kết tháng (F2)
- [ ] `POST /v1/summarize-month { stats }`: 2–4 câu, nêu nhóm tăng hoặc giảm nhiều nhất và mức còn lại so với ngân sách. **Mọi con số phải lấy nguyên từ `stats`.** Kiểm sau khi sinh: số nào trong câu trả lời không có trong `stats` thì sinh lại hoặc trả 502.

### Chiều: trợ lý hỏi đáp (F4)
- [ ] `POST /v1/chat { message, history, context }`:
  - System prompt: chỉ trả lời dựa trên `context`. Thiếu dữ liệu thì nói rõ là chưa có. Không tư vấn đầu tư.
  - Câu hỏi về lừa đảo thì gọi RAG để trả lời kèm nguồn.
  - Thử 5 loại câu hỏi: còn tiêu được bao nhiêu · chi nhiều nhất vào đâu · so với tháng trước · gói đăng ký định kỳ · "mua món 3 triệu có lỡ ngân sách không".
  - Giữ tối đa 6 lượt `history`.

### Chiều: kiểm chất lượng và chốt
- [ ] `tests/test_contract.py`: mỗi endpoint trả đúng schema trong `docs/API.md`.
- [ ] `tests/eval.py`: chạy 3 kịch bản lừa, 10 ảnh mẫu và 5 câu hỏi, in độ trễ và kết quả. Đạt khi **p95 < 3,5 giây** và không có con số tự tạo.
- [ ] Cache theo hash đầu vào (dict trong bộ nhớ) cho các kịch bản demo.
- [ ] Ghép vào `docker-compose`, cùng backend chạy luồng A–D trên VPS.

**Xong ngày 2:** đủ 7 endpoint, backend chuyển từ `aiUsed: false` sang `true` cho mọi luồng.

---

## Kết quả đo model (điền khi thử)

| Tác vụ | Model | Độ trễ trung bình | Ghi chú |
|---|---|---|---|
| explain-risk | gemini-3.5-flash-lite (minimal) + RAG embedding | 1,59 s (max 1,79 s, n=2) | gồm embedding câu truy vấn; gắn đúng `scam_task` |
| classify (8 dòng) | gemini-3.5-flash-lite | 0,88 s | 8/8 đúng nhóm; chưa đo lô 50 dòng |
| extract (chữ) | gemini-3.5-flash-lite | 0,89 s | invitation từ text OCR |
| extract (VLM) | gemini-3.5-flash-lite | 1,43 s | payment_page ảnh 900×600 |
| summarize-month | gemini-3.5-flash-lite | 0,81 s | có/không ngân sách |
| chat | gemini-3.5-flash-lite | 1,03 s (max 1,54 s, n=6) | 5 loại câu hỏi + 1 câu ngoài phạm vi |
| embedding | gemini-embedding-001 | (nằm trong explain-risk/chat) | timeout riêng 0,8 s |

Đo ngày 25/11/2026 bằng `python scripts/smoke_live.py`, mỗi trường hợp chạy 1 lần (chưa đủ để tính p95).
