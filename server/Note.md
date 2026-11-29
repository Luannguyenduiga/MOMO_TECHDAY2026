làm

# Note.md — Việc cần làm phần AI và BE để kịp nộp 3/12

Cập nhật: 27/11/2026. Kế hoạch tổng: [docs/KE_HOACH_TIEP_THEO.md](../docs/KE_HOACH_TIEP_THEO.md). Luồng demo A–D: file ý tưởng `docs/Khoan_Da_Bao_Cao_v2.docx`.

**Nguyên tắc:** demo chạy trọn luồng A–D trên môi trường deploy, cả khi có AI lẫn khi mất AI, quan trọng hơn mọi tính năng mới. Bỏ hẳn agent "hỏi lại trước khi chuyển" (mục 4 của kế hoạch); chỉ đưa vào slide "hướng phát triển".

Mức ưu tiên: **P0** = thiếu thì demo hỏng · **P1** = làm demo tốt hơn rõ rệt · **P2** = còn thời gian mới làm.

## Lịch

| Ngày         | AI                                                                                                                          | BE                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 28/11         | A1 dự phòng nhiều tầng, A3 sửa chat                                                                                    | B1 deploy, B4 lint                                                                    |
| 29/11         | A2 cache demo, A4 explain-risk                                                                                              | B2 e2e luồng A–D, B3 cache demo, B5 `categorySource`                              |
| 30/11 – 1/12 | A5–A7 (nếu kịp)                                                                                                          | B6 luật hối thúc, chạy luồng A–D cùng FE trên môi trường deploy, sửa lỗi |
| 2/12          | Đóng băng code. Bật thanh toán Gemini (đặt giới hạn chi tiêu), chạy trước các kịch bản demo để cache sẵn | Đóng băng code. Kiểm tra link demo, tài khoản demo                              |

---

## Phần AI (`ai-service/`)

### A1 · P0 · Dự phòng nhiều tầng cho từng endpoint

**File:** `ai-service/app/llm/client.py`, `ai-service/app/config.py`, `ai-service/app/services/classify.py` (chỉ đổi dòng gọi `llm.chat_json`, thêm `allow_local=True`), `.env.example`, test: `ai-service/tests/llm/test_client.py`, `ai-service/tests/test_ai_endpoints.py`

- `LLMClient` nhận danh sách model theo endpoint: mọi endpoint đi **Gemini → Gemini key thứ hai**; riêng `classify` thêm **`khoanda-classify` (Ollama)** ở cuối.
- Chỉ chuyển sang model kế tiếp khi lời gọi lỗi (timeout, 429, 5xx, mất mạng). Sai định dạng 2 lần thì vẫn trả 502 như cũ (key thứ hai cùng model, sai y vậy).
- Chia thời gian: model chính tối đa ~2 s để tầng sau còn thời gian. Tầng Ollama có thời gian chờ riêng (8–10 s), vì `khoanda-classify` lô 6–10 có p95 22 s (xem `docs_ai/FINETUNE_REPORT.md`). Model trên máy chỉ nhận lô ≤ 5 giao dịch.
- Biến môi trường mới: `AI_API_KEY_2` (key thứ hai), `FALLBACK_AI_*` cho Ollama. Cập nhật `.env.example`.
- **Xong khi:** đặt sai `AI_API_KEY` → các endpoint vẫn trả kết quả bằng key thứ hai; tắt cả hai key → backend dùng câu dự phòng, `aiUsed: false`. Có test cho từng trường hợp.
- **Trạng thái 28/11:** phía AI xong (key thứ hai là `AI_API_KEY1`; key chính chờ 2 s khi có key 2; Ollama chờ riêng 10 s, chỉ `classify`). Phía BE cũng xong: `classify` có timeout riêng `AI_CLASSIFY_TIMEOUT_MS = 15_000` (`server/src/ai-client/ai-client.service.ts`), `AI_BATCH_SIZE` giảm 10 → 5. Đo thật: cả hai key hỏng → `khoanda-classify` trả 200 trong ~3,7 s (model đã nạp; cần `OLLAMA_KEEP_ALIVE=-1`).

### A2 · P0 · Cache theo hash đầu vào cho kịch bản demo

**File:** `ai-service/app/routers/ai.py` (hoặc file mới `ai-service/app/cache.py`), `ai-service/app/config.py` (TTL), test: `ai-service/tests/test_ai_endpoints.py`

- Cache kết quả `explain-risk`, `extract` (theo hash ảnh), `chat`, `summarize-month` theo hash đầu vào, TTL dài (vd. 24 h), trong bộ nhớ.
- Ngày 2/12 chạy trước các kịch bản demo để cache có sẵn câu trả lời: lúc demo nhanh và không phụ thuộc quota Gemini.
- Lưu ý: cache ở BE (`ai-client.service.ts`) có `userId` trong khoá, mà mỗi phiên dùng thử là user mới, nên không trúng giữa các phiên. Cache ở AI service không có `userId` thì trúng.
- **Xong khi:** gọi lại cùng kịch bản lần 2 trả về < 100 ms, không gọi Gemini.

### A3 · P0 · Sửa chất lượng câu trả lời chatbot (`/v1/chat`)

**File:** `ai-service/app/prompts/chat.md`, `ai-service/app/services/chat.py`; tên nhóm gửi đi trong `server/src/assistant/assistant.service.ts` (`buildContext`) và `server/src/transactions/category.ts`

Đã thấy khi gọi thật ngày 27/11:

- Còn lẫn tên nhóm tiếng Anh: "ăn uống **(food)**". Dịch tên nhóm trong `context` sang tiếng Việt trước khi gửi model.
- Lộ cách tính: "(lấy ngân sách trừ tổng chi)". Sửa `prompts/chat.md`: không giải thích công thức.
- Lặp câu ở câu trả lời về lừa đảo ("không nạp tiền để rút..." hai lần). Thêm quy tắc "không nhắc lại một ý".
- **Xong khi:** 3 câu hỏi mẫu ("Tháng này chi nhiều nhất vào đâu?", "Còn tiêu được bao nhiêu?", "Có người bảo nạp tiền làm nhiệm vụ…") không còn 3 lỗi trên.

### A4 · P1 · `explain-risk` khớp sai thủ đoạn

**File:** `ai-service/app/services/explain_risk.py` (câu truy vấn RAG), `ai-service/app/config.py` (`rag_match_min_score`), `ai-service/app/rag/search.py`, `ai-service/app/prompts/explain_risk.md`

- Nội dung "nap luot choi tai F88" bị khớp "Thuê tài khoản quảng cáo Facebook, Google chạy bùng tiền". Tăng ngưỡng điểm RAG cho `explain-risk`, hoặc tạo câu truy vấn RAG từ `reasons` thay vì nguyên nội dung.
- `explain-risk` hay chép gần nguyên ví dụ mẫu trong prompt: viết lại ví dụ cho đa dạng.
- **Xong khi:** 5 kịch bản demo đều khớp đúng thủ đoạn hoặc không gắn `scamMatch`.

### A5 · P1 · Thử `extract` với ảnh thật

**File:** `ai-service/tests/images/` (mới), `ai-service/app/services/extract.py`, `ai-service/app/prompts/extract.md`, `ai-service/scripts/smoke_live.py`

- Tạo `tests/images/` với ~10 ảnh: lời mời đầu tư, tin nhắn "làm nhiệm vụ", shop giả, tin nhắn giả ngân hàng có link (vd. ảnh SMS giả ACB ngày 27/11), lịch sử chuyển khoản.
- Kiểm `text` và `links[]` AI đọc được, đo độ trễ (ảnh ACB: ~3,6 s).

### A6 · P2 · Đo RAG bằng embedding thật

**File:** `ai-service/scripts/eval_rag.py`, `ai-service/docs_ai/RAG_EVAL_REPORT.md`

- `docs_ai/RAG_EVAL_REPORT.md` hiện mới đo bằng từ khoá. Chạy `scripts/eval_rag.py` với `gemini-embedding-001`, cập nhật báo cáo (số liệu cho slide).

### A7 · P2 · Fine-tune

**File:** `ai-service/models/Modelfile`, `ai-service/data/finetune/`, `ai-service/scripts/eval_classify.py`, `ai-service/docs_ai/FINETUNE_REPORT.md`

- Đặt `OLLAMA_KEEP_ALIVE=-1` trên máy chạy Ollama.
- Bản 3B (`classify_lora.zip` ngày 27/11) chưa xuất GGUF, model gốc 3B kém 4B 20 điểm → giữ v1 (4B). Train lại đủ 1 epoch, `max_seq_length = 4096` để sau 3/12.

---

## Phần BE (`server/`)

### B1 · P0 · Deploy

**File:** `docker-compose.yml`, `server/Dockerfile`, `server/docker-entrypoint.sh`, `ai-service/Dockerfile`, `.env.example`, `server/src/main.ts` (CORS), `client/vite.config.js`, `client/src/api.js`

- Chọn nơi chạy: VPS (an toàn nhất cho demo, chạy đúng `docker compose` đã thử) hoặc Render free + Neon + Vercel (miễn phí nhưng ngủ khi không có truy cập → phải ping trước khi demo).
- Biến môi trường trên môi trường deploy (không commit): `JWT_SECRET` mạnh, `AI_INTERNAL_KEY`, `DATABASE_URL`, `AI_SERVICE_URL`, `CORS_ORIGIN` = tên miền FE, `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` = tên miền FE (sai là Face ID không chạy), `FOLLOWUP_DELAY_SECONDS=60` cho demo.
- Lần chạy đầu: `RUN_SEED=1` (container tự `migrate deploy` + seed), sau đó bỏ.
- FE build với `VITE_API_URL=https://<api>/api`.
- **Xong khi:** từ điện thoại mở link FE, tạo phiên dùng thử, chuyển tiền, kiểm nhanh ảnh đều chạy qua HTTPS.

### B2 · P0 · Test e2e cho 4 luồng A–D

**File:** `server/test/flows/flows.e2e-spec.ts` (mới), dùng `server/test/helpers/test-app.ts`

- `test/flows/flows.e2e-spec.ts`: mỗi luồng một chuỗi gọi API giống người dùng thật, bằng tài khoản dùng thử. Chạy 2 lần: AI giả trả kết quả, và AI lỗi (dự phòng).
  - A: `/auth/demo` → `/transactions` → `/insights/monthly` → `/assistant/chat`.
  - B: `/transfers/check` (kịch bản lừa → `high`, chuyển cho mẹ → `low`) → `/transfers` `send` → thông báo nhắc lại → `/reports`.
  - C: `/quick-check` ảnh có link → `links[]` → `/link-check`.
  - D: `/transfers/check` → `/transfers` `vault` → PIN → `/vault/:id/release`.
- Đây cũng là checklist để chạy tay cùng FE trên môi trường deploy.

### B3 · P0 · Kịch bản demo cố định

**File:** `docs/KICH_BAN_DEMO.md` (mới), `server/src/ai-client/ai-client.service.ts` (khoá cache), `server/src/common/ttl-cache.ts`, `server/src/prisma/demo-data.ts`

- Chốt 4–5 kịch bản (người nhận, số tiền, nội dung, ảnh) và ghi vào `docs/KICH_BAN_DEMO.md`; kiểm từng kịch bản ra đúng mức rủi ro mong muốn.
- Đặt cache AI dùng chung giữa các phiên cho kịch bản demo (xem A2) hoặc bỏ `userId` khỏi khoá cache của `explain-risk`.

### B4 · P0 · Sạch lint trước khi đóng băng

**File:** `server/src/assistant/assistant.service.ts`, `server/test/helpers/test-app.ts`, `server/test/**/*.e2e-spec.ts`

- `src/assistant/assistant.service.ts:208` sai định dạng prettier (đoạn trả lời dự phòng "tiền ăn"): chạy `pnpm lint`.
- `test/helpers/test-app.ts` và các file test cũ còn nhiều lỗi `no-unsafe-*` (không chặn build); sửa nếu còn thời gian.

### B5 · P1 · Trả `categorySource` cho FE

**File:** `server/src/transactions/dto/transaction.dto.ts`, `server/src/transactions/transactions.service.ts`, `server/docs_server/API.md`, test: `server/test/transactions/transactions.e2e-spec.ts`

- `GET /transactions` chưa trả `categorySource` (`rule` / `ai` / `user`), nên FE không hiện được nhãn "AI đã phân loại" — điểm cộng khi demo luồng A. Thêm vào DTO và `API.md`.

### B6 · P1 · Luật nội dung "hối thúc, đe doạ"

**File:** `server/src/risk/risk.rules.ts`, test: `server/test/risk/risk.rules.spec.ts`

- Tin nhắn giả VNeID ("tài khoản sắp bị khoá", "cập nhật ngay", "hạn chót 24h") mới ra `medium` (60). Thêm dấu hiệu hối thúc (`hạn chót`, `trong 24h`, `ngay lập tức`, `sẽ bị khoá`…) để kịch bản này lên `high`. Có test cho cả trường hợp không được bắt nhầm (thông báo thật của ngân hàng).

### B7 · P2 · Linh tinh

**File:** `server/src/notifications/notifications.service.ts`, `server/src/main.ts` (Swagger), `server/src/auth/auth.service.ts` (cron)

- `notifications.service.ts`: `createdAt` trả về đang lấy từ `sendAt` (thời điểm gửi, không phải lúc tạo). Chốt với FE là cố ý hay sửa.
- Swagger `/docs` đang mở công khai: giữ cho ban giám khảo xem, hoặc tắt khi `NODE_ENV=production`.
- DB dev đang có ~414 tài khoản do test cũ tạo. Không cần xoá tay: cron mỗi giờ trong `auth.service.ts` tự xoá tài khoản dùng thử quá 24 h khi backend chạy. Test e2e giờ chạy trên DB riêng `khoanda_test` nên không phình thêm.

---

## Đã xong (24–27/11)

| Phần | Việc                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI    | 7 endpoint chạy Gemini; RAG 100 thủ đoạn; fine-tune `khoanda-classify` 94,2% (gốc 81,1%, Gemini 95,3%) + báo cáo; `extract` trả `text`, `links[]`, `summary`                                                                                                                                                                                                                       |
| BE    | Dockerfile + entrypoint migrate/seed; middleware rate limit + log; AI phân loại lại giao dịch luật không bắt được; `POST /link-check` (lần theo link, chống SSRF từng bước); `/quick-check` tách và chấm link trong chữ/ảnh; luật link mới, `ACCOUNT_ALERT`, thêm 12 ngân hàng/ví; tài khoản bị ≥ 3 người báo cáo +15 điểm; test e2e chạy trên DB riêng |
| Test  | BE 94 unit + 177 e2e, AI 95 test, đều qua                                                                                                                                                                                                                                                                                                                                                          |

## Lỗi cũ đã sửa

| Mã    | Lỗi                                                                                  | Trạng thái         |
| ------ | ------------------------------------------------------------------------------------- | -------------------- |
| BUG-01 | `PATCH /transactions/:id/category` dùng `@Query('id')` thay vì `@Param('id')` | ✅ Đã sửa         |
| BUG-02 | Thiếu `ALREADY_REPORTED` trong `ErrorCode` → 500                                | ✅ Đã sửa         |
| BUG-03 | Thiếu `ALREADY_RELEASED` → 500                                                    | ✅ Đã sửa         |
| BUG-04 | Thiếu `UNSUPPORTED_MEDIA` → 500                                                   | ✅ Đã sửa         |
| BUG-05 | `GET /help/scam-guide` thiếu `@Public()`                                         | ✅ Đã sửa (PR #9) |

## Lỗi mới phát hiện (test A3 — 28/11)

| Mã    | Lỗi | Mức | File cần sửa | Trạng thái |
| ------ | ---- | ---- | ------------- | ----------- |
| BUG-06 | `/v1/chat`: `validate()` không enforce quy tắc "không giải thích công thức" — prompt có rule nhưng model vi phạm vẫn pass, reply chứa "lấy … trừ …" được trả về | P0 | `ai-service/app/services/chat.py` | ✅ Đã sửa |
| BUG-07 | `/v1/chat`: `validate()` không enforce quy tắc "không lặp ý" — reply lặp cùng lời khuyên hai lần vẫn pass | P0 | `ai-service/app/services/chat.py` | ✅ Đã sửa |
| BUG-08 | `/v1/chat`: `collect_numbers()` đọc cả trường `note` và `counterparty` trong `recentTransactions` (do người khác viết) → số injection trong note được đưa vào `allowed`, cho phép model trả số bịa từ note mà không bị reject | P1 | `ai-service/app/services/chat.py` (tách `allowed` thành hai tập: số từ context có cấu trúc vs. chuỗi tự do của bên thứ ba) | ✅ Đã sửa |
