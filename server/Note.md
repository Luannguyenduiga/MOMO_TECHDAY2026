# Note.md — Việc cần làm phần AI và BE để kịp nộp 3/12

Cập nhật: 01/12/2026 (nhánh `fix/rag-explain-and-bugs`). Kế hoạch tổng: [docs/KE_HOACH_TIEP_THEO.md](../docs/KE_HOACH_TIEP_THEO.md). Luồng demo A–D: file ý tưởng `docs/Khoan_Da_Bao_Cao_v2.docx`.

**Nguyên tắc:** demo chạy trọn luồng A–D trên môi trường deploy, cả khi có AI lẫn khi mất AI, quan trọng hơn mọi tính năng mới. Bỏ hẳn agent "hỏi lại trước khi chuyển" (mục 4 của kế hoạch); chỉ đưa vào slide "hướng phát triển".

Mức ưu tiên: **P0** = thiếu thì demo hỏng · **P1** = làm demo tốt hơn rõ rệt · **P2** = còn thời gian mới làm.

## Lịch

| Ngày         | AI                                                                                                                          | BE                                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 28/11         | ✅ A1 dự phòng nhiều tầng, ✅ A3 sửa chat                                                                              | ✅ B1 deploy, ✅ B4 lint                                                                                                                                         |
| 29/11         | ✅ A2 cache demo, ⚠️ A4 explain-risk (chưa xử lý ngưỡng RAG)                                                         | ⚠️ B2 e2e luồng A–D (viết xong, DB test không chạy được), ⚠️ B3 cache demo (chưa chốt kịch bản), ❌ B5 `categorySource` (chưa thêm vào DTO) |
| 30/11 – 1/12 | ❌ A5–A7 (chưa làm)                                                                                                      | ⚠️ B6 luật hối thúc (chưa thêm regex mới), chạy luồng A–D cùng FE trên môi trường deploy, sửa lỗi                                              |
| 2/12          | Đóng băng code. Bật thanh toán Gemini (đặt giới hạn chi tiêu), chạy trước các kịch bản demo để cache sẵn | Đóng băng code. Kiểm tra link demo, tài khoản demo                                                                                                         |

## Hôm nộp 3/12: giữ app thức, đỡ tốn hạn mức free

Render free cho service ngủ sau 15 phút không có request (lần gọi đầu mất 30–60 s). Dùng **cron-job.org** gọi mỗi 10 phút, **chỉ trong ngày 3/12**:

| Job           | URL                                         |
| ------------- | ------------------------------------------- |
| `khoanda-ai`  | `https://khoanda-ai.onrender.com/health`    |
| `khoanda-api` | `https://khoanda-api.onrender.com/docs`     |

- Execution schedule → **Custom**, crontab: `*/10 6-23 3 12 *` (mỗi 10 phút, 6:00–23:50, ngày 3/12). Muốn test tối 2/12 thì dùng `*/10 6-23 2-3 12 *`.
- Tab **ADVANCED** → Time zone = `Asia/Ho_Chi_Minh` (mặc định UTC sẽ lệch 7 tiếng); tăng **Timeout** tối đa để lần đánh thức đầu không báo lỗi.
- Kiểm tra cột **Next executions** hiện "December 3, 2026 6:00 AM".
- Tốn ~36 giờ / 750 giờ free của Render (chạy cả tháng sẽ hết hạn mức giữa tháng 12 → **không để cron chạy liên tục**).

Hạn mức (đo 30/11):

| Dịch vụ  | Đã dùng                                                           | Ghi chú                                                                                         |
| -------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Render   | 3,73 / 750 giờ · 1 MB / 5 GB băng thông · 4 / 500 phút build      | Chưa gắn thẻ → vượt hạn mức thì service bị dừng, không bị trừ tiền                              |
| Netlify  | 254,5 / 300 credits (chu kỳ đến 21/12)                            | ~15 credits mỗi lần deploy production → **gộp thay đổi `client/`**, giữ ≥ 50 credits dự phòng   |
| Postgres | ~9,5 MB / 1 GB                                                    | Gói free hết hạn 30 ngày sau khi tạo (xem `khoanda-db → Info`)                                  |

Trước giờ demo: mở app 1 lần để chắc đã thức; thử đăng nhập, chat AI (`aiUsed: true`), nạp tiền, chuyển nội bộ, két an toàn.

---

## Phần AI (`ai-service/`)

### A1 · P0 · Dự phòng nhiều tầng cho từng endpoint — ✅ XONG

**File:** `ai-service/app/llm/client.py`, `ai-service/app/config.py`, `ai-service/app/services/classify.py`, `.env.example`

- `LLMClient` nhận danh sách model theo endpoint: mọi endpoint đi **Gemini → Gemini key thứ hai**; riêng `classify` thêm **`khoanda-classify` (Ollama)** ở cuối.
- Chỉ chuyển sang model kế tiếp khi lời gọi lỗi (timeout, 429, 5xx, mất mạng). Sai định dạng 2 lần thì vẫn trả 502 như cũ.
- Chia thời gian: model chính tối đa ~2 s để tầng sau còn thời gian. Tầng Ollama có thời gian chờ riêng (10 s), chỉ `classify`.
- Biến môi trường: `AI_API_KEY1` (key thứ hai), `FALLBACK_AI_*` cho Ollama. Đã cập nhật `.env.example`.
- Phía BE: `classify` có timeout riêng `AI_CLASSIFY_TIMEOUT_MS = 15_000`, `AI_BATCH_SIZE` giảm 10 → 5.
- Đo thật: cả hai key hỏng → `khoanda-classify` trả 200 trong ~3,7 s (model đã nạp; cần `OLLAMA_KEEP_ALIVE=-1`).

### A2 · P0 · Cache theo hash đầu vào cho kịch bản demo — ✅ XONG

**File:** `ai-service/app/cache.py`, `ai-service/app/routers/ai.py`, `ai-service/app/config.py`

- `MemoryTTLCache` in-memory, TTL 24h, LRU eviction khi vượt `cache_max_items=500`.
- Cache `explain-risk`, `summarize-month`, `chat` qua hàm `cached()` trong router. `extract` không cache (không giữ ảnh trong bộ nhớ lâu).
- Key = SHA256(endpoint + body JSON). Không có `userId` → các phiên demo khác nhau vẫn trúng cache.
- **Lưu ý BUG-09**: cache `/chat` theo toàn bộ body kể cả `history` và `context` — hai user khác nhau gửi cùng message + context sẽ trúng cache nhau. Đây là thiết kế có chủ ý cho demo nhưng tiềm ẩn rò rỉ dữ liệu giữa user trên production.

### A3 · P0 · Sửa chất lượng câu trả lời chatbot (`/v1/chat`) — ✅ XONG

**File:** `ai-service/app/prompts/chat.md`, `ai-service/app/services/chat.py`

- ✅ Dịch tên nhóm sang tiếng Việt: `vi_categories()` đổi `food` → `ăn uống` trước khi gửi model. Prompt rule 10 bổ sung.
- ✅ Không lộ công thức: `require_no_formula()` trong `validate()` bắt cụm “lấy … trừ …”, “ngân sách trừ”, “trừ đi”. Prompt rule 2 bổ sung.
- ✅ Không lặp ý: `require_no_repeated_advice()` kiểm các cụm lời khuyên xuất hiện > 1 lần. Prompt rule 9 bổ sung.
- ✅ BUG-08 sửa: `without_free_text()` loại `note`/`counterparty`/`name` khỏi tập số hợp lệ.

### A4 · P1 · `explain-risk` khớp sai thủ đoạn — ✅ XONG (01/12)

**File:** `ai-service/app/services/explain_risk.py`, `ai-service/app/config.py`, `ai-service/app/prompts/explain_risk.md`

- Nội dung "nap luot choi tai F88" bị khớp "Thuê tài khoản quảng cáo Facebook, Google chạy bùng tiền". Cần tăng ngưỡng điểm RAG hoặc tạo câu truy vấn RAG từ `reasons` thay vì nguyên nội dung.
- `explain-risk` hay chép gần nguyên ví dụ mẫu trong prompt: viết lại ví dụ cho đa dạng.
- **Xong khi:** 5 kịch bản demo đều khớp đúng thủ đoạn hoặc không gắn `scamMatch`.
- ✅ Đã sửa: ngưỡng riêng theo cách tìm (`Settings.rag_min_score`): embedding 0,72 (câu bình thường đạt tới 0,697), từ khoá giữ 0,55; chat 0,65 / 0,33. `ScoredScamMatch.via` cho biết cách tìm.
- ✅ Prompt nhận `scamMatch.whatToDo` (≤ 3 ý, từ nguồn chính thống), bỏ ví dụ "gọi lại cho người quen"/"chờ thêm", cấm khuyên chung chung khi mức `high`.
- Đo lại 43 tình huống: Faithfulness 85,7% → **100%**, Answer Relevance 4,36 → **5,0/5**, câu bình thường bị gắn nhầm 12/12 → **0/12** (README mục "Kết quả đánh giá mô hình").

### A5 · P1 · Thử `extract` với ảnh thật — ❌ CHƯ A LÀM

**File:** `ai-service/tests/images/` (mới), `ai-service/app/services/extract.py`, `ai-service/scripts/smoke_live.py`

- Tạo `tests/images/` với ~10 ảnh: lời mời đầu tư, tin nhắn "làm nhiệm vụ", shop giả, tin nhắn giả ngân hàng có link, lịch sử chuyển khoản.
- Kiểm `text` và `links[]` AI đọc được, đo độ trễ (ảnh ACB: ~3,6 s).

### A6 · P2 · Đo RAG bằng embedding thật — ✅ XONG (01/12)

**File:** `ai-service/scripts/eval_rag.py`, `ai-service/docs_ai/RAG_EVAL_REPORT.md`

- `scripts/eval_rag.py`: Retrieval + Context Relevance, embedding và từ khoá, thêm 12 câu bình thường (`--offline` = chỉ từ khoá).
- `scripts/eval_explain_risk.py`: Faithfulness + Answer Relevance bằng LLM-as-judge; kết quả từng câu ở `data/rag_eval/`.
- Số liệu đưa vào README. `RAG_EVAL_REPORT.md` thêm ghi chú sửa số sai (precision@3 thật là 0,395).

### A7 · P2 · Fine-tune — ⚠️ GIỮ NGUYÊN V1

**File:** `ai-service/models/Modelfile`, `ai-service/docs_ai/FINETUNE_REPORT.md`

- Bản 3B (`classify_lora.zip` ngày 27/11) chưa xuất GGUF, model gốc 3B kém 4B 20 điểm → giữ v1 (4B, 94,2%). Train lại đủ 1 epoch, `max_seq_length = 4096` để sau 3/12.
- Cần đặt `OLLAMA_KEEP_ALIVE=-1` trên máy chạy Ollama.

---

## Phần BE (`server/`)

### B1 · P0 · Deploy — ✅ XONG

**File:** `docker-compose.yml`, `server/Dockerfile`, `server/docker-entrypoint.sh`, `ai-service/Dockerfile`, `.env.example`

- Docker Compose chạy được. Container tự `migrate deploy` + seed khi `RUN_SEED=1`.
- CORS, `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN`, `FOLLOWUP_DELAY_SECONDS=60` cho demo đã có trong `.env.example`.
- **Còn cần:** chọn VPS hoặc Render/Neon/Vercel, đặt biến môi trường thật, kiểm tra từ điện thoại qua HTTPS.

### B2 · P0 · Test e2e cho 4 luồng A–D — ✅ XONG (01/12)

**File:** `server/test/flows/flows.e2e-spec.ts` (mới), `server/test/helpers/test-app.ts`

- File test đã viết đủ 4 luồng A–D. Khi chạy `pnpm run test:e2e` trên máy không có DB `khoanda_test` → toàn bộ `beforeAll` timeout 5s, 131/206 test fail.
- ✅ 01/12: **206/206 e2e pass** trên `khoanda_test` (bật `docker start khoanda_db_local`). Lỗi cũ là do chạy song song nhiều worker cùng dựng app → quá giờ; `jest-e2e.json` đặt `maxWorkers: 1`.
- ✅ Sửa `topup.e2e-spec.ts`: xoá biến `TOPUP_BANK_*` thì ConfigModule lấy lại từ `server/.env` của máy dev → đặt chuỗi rỗng.
- Vẫn dùng làm checklist chạy tay cùng FE trên môi trường deploy.

### B3 · P0 · Kịch bản demo cố định — ⚠️ CHA CHỐT

**File:** `docs/KICH_BAN_DEMO.md` (mới), `server/src/ai-client/ai-client.service.ts`

- Chưa chốt 4–5 kịch bản (người nhận, số tiền, nội dung, ảnh) vào `docs/KICH_BAN_DEMO.md`.
- Cache AI ở AI service đã không có `userId` → các phiên demo khác nhau sẽ trúng cache. Cần chạy trước ngày 2/12 để warm cache.

### B4 · P0 · Sạch lint trước khi đóng băng — ⚠️ `src/` SẠCH, TEST CŨ CÒN NO-UNSAFE

**File:** `server/src/assistant/assistant.service.ts`, `server/test/helpers/test-app.ts`, `server/test/**/*.e2e-spec.ts`

- `src/assistant/assistant.service.ts` đã sửa định dạng prettier.
- `test/helpers/test-app.ts` và các file test cũ còn nhiều lỗi `no-unsafe-*` (không chặn build). Chạy `pnpm exec eslint "{src,apps,libs,test}/**/*.ts"` để kiểm tra.

### B5 · P1 · Trả `categorySource` cho FE — ✅ BE XONG (01/12), FE chưa hiện nhãn

**File:** `server/src/transactions/dto/transaction.dto.ts`, `server/src/transactions/transactions.service.ts`, `server/docs_server/API.md`

- `TransactionResponseDto` hiện không có trường `categorySource`. `toDto()` trong `transactions.service.ts` cũng không map trường này.
- FE không hiện được nhãn "AI đã phân loại" — điểm cộng khi demo luồng A.
- Cần thêm `categorySource: CategorySource` vào `TransactionResponseDto` và `toDto()`, cập nhật `API.md`.

### B6 · P1 · Luật nội dung "hối thúc, đe doạ" — ✅ XONG (01/12)

**File:** `server/src/risk/risk.rules.ts`, test: `server/test/risk/risk.rules.spec.ts`

- Tin nhắn giả VNeID ("tài khoản sắp bị khoá", "cập nhật ngay", "hạn chót 24h") hiện chỉ ra `medium` (60). `ACCOUNT_ALERT_RE` có `sap bi khoa` nhưng chưa có `han chot`, `trong 24h`, `ngay lap tuc`.
- Cần mở rộng `ACCOUNT_ALERT_RE` hoặc thêm luật `URGENCY_PRESSURE` riêng để kịch bản này lên `high`. Có test cho cả trường hợp không bắt nhầm thông báo thật của ngân hàng.
- ✅ Thêm luật `URGENCY_PRESSURE` (15 điểm): "hạn chót", "trong 24h/30 phút", "ngay lập tức", "khẩn cấp", "nếu không… sẽ bị khoá". Chỉ tính khi có link (tin OTP thật có "trong 5 phút" nhưng không có link). Tin VNeID giả 60 → **75 (high)**. Có câu dự phòng trong `fallback.ts`.

### B7 · P2 · Linh tinh — ⚠️ MỘT PHẦN

**File:** `server/src/notifications/notifications.service.ts`, `server/src/main.ts`, `server/src/auth/auth.service.ts`

- **BUG-09 (đã chốt: không phải lỗi):** `createdAt` trả FE là lúc thông báo hiện ra (`sendAt`); thông báo nhắc lại tạo lúc chuyển nhưng 15 phút sau mới hiện, danh sách cũng sắp theo `sendAt`. Đã thêm chú thích + test.
- Swagger `/docs` đang mở công khai: giữ cho ban giám khảo xem.
- Cron xoá tài khoản demo quá 24h đã có trong `auth.service.ts`, chạy mỗi giờ.

---

## Tổng kết tiến độ (01/12)

| Mục                       | Trạng thái                          |
| -------------------------- | ------------------------------------- |
| A1 Dự phòng nhiều tầng | ✅ Xong                               |
| A2 Cache demo              | ✅ Xong                               |
| A3 Sửa chat               | ✅ Xong                               |
| A4 explain-risk RAG        | ✅ Xong (01/12)                       |
| A5 Thử extract ảnh thật | ❌ Chưa làm                         |
| A6 Đo RAG embedding thật | ✅ Xong (01/12)                       |
| A7 Fine-tune               | ⚠️ Giữ v1 (4B, 94,2%)              |
| B1 Deploy                  | ✅ Code xong, cần deploy thật       |
| B2 E2e luồng A–D         | ✅ 206/206 pass (01/12)               |
| B3 Kịch bản demo         | ⚠️ Chưa chốt kịch bản           |
| B4 Lint                    | ⚠️ `src/` sạch, test cũ còn no-unsafe |
| B5 categorySource          | ✅ BE xong, FE chưa hiện nhãn          |
| B6 Luật hối thúc        | ✅ Xong (01/12)                       |
| B7 Linh tinh               | ✅ BUG-09 chốt: không phải lỗi        |

---

## Đã xong (24–27/11)

| Phần | Việc                                                                                                                                                                                                                                                                                                                                                                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI    | 7 endpoint chạy Gemini; RAG 100 thủ đoạn; fine-tune `khoanda-classify` 94,2% (gốc 81,1%, Gemini 95,3%) + báo cáo; `extract` trả `text`, `links[]`, `summary`                                                                                                                                                                                                          |
| BE    | Dockerfile + entrypoint migrate/seed; middleware rate limit + log; AI phân loại lại giao dịch luật không bắt được; `POST /link-check` (lần theo link, chống SSRF); `/quick-check` tách và chấm link trong chữ/ảnh; luật link mới, `ACCOUNT_ALERT`, thêm 12 ngân hàng/ví; tài khoản bị ≥ 3 người báo cáo +15 điểm; test e2e chạy trên DB riêng |
| Test  | BE 97 unit + 206 e2e (75 pass khi không có DB), AI 158 test, đều qua khi có DB                                                                                                                                                                                                                                                                                                     |

---

## Bảng bug

### Đã sửa

| Mã    | Lỗi                                                                                                                               | Trạng thái                                     |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| BUG-01 | `PATCH /transactions/:id/category` dùng `@Query('id')` thay vì `@Param('id')`                                              | ✅ Đã sửa                                     |
| BUG-02 | Thiếu `ALREADY_REPORTED` trong `ErrorCode` → 500                                                                             | ✅ Đã sửa                                     |
| BUG-03 | Thiếu `ALREADY_RELEASED` → 500                                                                                                 | ✅ Đã sửa                                     |
| BUG-04 | Thiếu `UNSUPPORTED_MEDIA` → 500                                                                                                | ✅ Đã sửa                                     |
| BUG-05 | `GET /help/scam-guide` thiếu `@Public()`                                                                                      | ✅ Đã sửa                                     |
| BUG-06 | `/v1/chat`: `validate()` không bắt reply lộ công thức tính                                                               | ✅ Đã sửa — `require_no_formula()`         |
| BUG-07 | `/v1/chat`: `validate()` không bắt reply lặp lời khuyên                                                                   | ✅ Đã sửa — `require_no_repeated_advice()` |
| BUG-08 | `/v1/chat`: số trong `note`/`counterparty` của bên thứ ba lọt vào `allowed` → model trả số bịa không bị reject | ✅ Đã sửa — `without_free_text()`          |
| BUG-09 | `toNotificationDto()` trả `sendAt` cho `createdAt` | ✅ Không phải lỗi — `sendAt` là lúc thông báo hiện ra (nhắc lại sau 15 phút); thêm chú thích + test |
| BUG-10 | `chat()` ở BE không qua `cached()` | ✅ Đã sửa — cache theo `userId` + câu hỏi + lịch sử + số liệu |
| BUG-11 | `config.py`: thiếu `AI_API_KEY` vẫn khởi động; `AI_INTERNAL_KEY` đọc sai tên biến (`AI_INTERNAL_API_KEY`), thiếu thì dùng mặc định `internal-key` | ✅ Đã sửa — bỏ `os.getenv`, `create_app()` dừng ngay nếu thiếu `AI_INTERNAL_KEY`/`AI_API_KEY`; biến để trống vẫn lấy giá trị mặc định như cũ |
| BUG-12 | `TransactionResponseDto` thiếu `categorySource` | ✅ Đã sửa BE + `API.md` (FE chưa hiện nhãn "AI đã phân loại") |
| BUG-13 | Tin VNeID giả chỉ ra `medium` | ✅ Đã sửa — luật `URGENCY_PRESSURE`, tin VNeID giả lên 75 (`high`) |
| BUG-14 | RAG embedding dùng chung ngưỡng 0,55 với từ khoá → câu bình thường bị gắn thủ đoạn (12/12) | ✅ Đã sửa — ngưỡng embedding 0,72 (0/12) |
| BUG-15 | `explain-risk` chép ví dụ "gọi lại cho người quen" vào mọi tình huống | ✅ Đã sửa — prompt nhận `whatToDo`, Faithfulness 85,7% → 100% |

### Cần sửa

Không còn lỗi mở trong bảng (01/12). Việc còn lại: FE hiện nhãn "AI đã phân loại" từ `categorySource` (B5), lint test cũ (B4), A5 thử ảnh thật, B3 chốt kịch bản demo.
