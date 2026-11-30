# Khoan Đã – Ví điện tử cảnh báo lừa đảo trước khi chuyển tiền

Bài dự thi **MoMo TechDay 2026**.

Khoan Đã là một ví điện tử giả lập. Mỗi lần người dùng chuyển tiền, hệ thống chấm rủi ro: kiểm tra tài khoản nhận đã từng bị báo cáo chưa, nội dung có dấu hiệu hối thúc không, số tiền có bất thường không… Nếu rủi ro cao, app **dừng lại một nhịp**, dùng AI giải thích bằng tiếng Việt vì sao đáng ngờ và đưa ra thủ đoạn lừa đảo giống nhất trong kho dữ liệu chính thống. Ngoài ra còn có kiểm tra nhanh ảnh, mã QR, đường link; két an toàn; ngân sách tháng; và trợ lý hỏi đáp chi tiêu.

| Thành phần          | Link                                   |
| --------------------- | -------------------------------------- |
| Web app (Netlify)     | ⚠️ *điền link Netlify*           |
| Backend API + Swagger | https://khoanda-api.onrender.com/docs  |
| AI service            | https://khoanda-ai.onrender.com/health |

**Tài khoản demo:** `minh@khoanda.vn` / `demo1234`. Tài khoản đã có sẵn 3 tháng giao dịch và các kịch bản lừa đảo mẫu.

> Backend và AI service chạy trên gói free của Render: nếu lâu không có người dùng, service sẽ ngủ và lần mở đầu tiên mất 30–60 giây. Trong lúc AI chưa sẵn sàng, app vẫn chạy và dùng nội dung dự phòng.

---

## 1. Kiến trúc

```
client (React PWA)  ──HTTPS──►  server (NestJS)  ──X-Internal-Key──►  ai-service (FastAPI)
  Tesseract.js OCR               luật chấm rủi ro,                       Gemini (chữ + ảnh),
  quét QR, Face ID               ví, két, thông báo                      RAG kho thủ đoạn,
                                     │                                   model fine-tune (classify)
                                PostgreSQL
```

- **Luật chạy trước, AI chạy sau.** Điểm rủi ro do luật ở backend tính. AI chỉ giải thích, đọc ảnh, phân loại và trả lời câu hỏi. Mọi lời gọi AI đều có giới hạn thời gian (4 giây); nếu AI lỗi, backend trả nội dung dự phòng (`aiUsed: false`) và luồng chuyển tiền không bị chặn.
- **AI chỉ nói số có thật.** Câu trả lời của AI chỉ được chứa những con số có trong dữ liệu backend gửi sang; câu nào có số lạ sẽ bị loại.
- **Dự phòng nhiều tầng:** Gemini key chính → Gemini key thứ hai → model fine-tune chạy trên máy (chỉ dùng cho phân loại) → nội dung dự phòng của backend.

| Thư mục                 | Nội dung                                  | Tài liệu chi tiết                        |
| ------------------------- | ------------------------------------------ | ------------------------------------------- |
| [client/](client/)         | Frontend React + Vite (PWA)                |                                             |
| [server/](server/)         | Backend NestJS + Prisma                    | [server/README.md](server/README.md)         |
| [ai-service/](ai-service/) | AI service FastAPI                         | [ai-service/README.md](ai-service/README.md) |
| [docs/](docs/)             | Hướng dẫn deploy, kế hoạch, báo cáo | [docs/DEPLOY.md](docs/DEPLOY.md)             |

## 2. Cách chạy

### Yêu cầu

- Node.js 20+, `pnpm` (cho server), `npm` (cho client)
- Python 3.11
- Docker (để chạy PostgreSQL)
- Một Gemini API key, lấy miễn phí ở [aistudio.google.com](https://aistudio.google.com)
- *(Không bắt buộc)* [Ollama](https://ollama.com), nếu muốn chạy model fine-tune trên máy

### Bước 1. Cấu hình

```bash
cp .env.example .env              # dùng cho docker compose
cp .env.example server/.env       # dùng cho backend chạy ngoài Docker
cp .env.example ai-service/.env   # dùng cho AI service
```

Các biến tối thiểu cần điền:

| Biến                                                                       | Ý nghĩa                                                              |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL` | Cơ sở dữ liệu                                                      |
| `JWT_SECRET`                                                              | Chuỗi ngẫu nhiên để ký token                                     |
| `AI_INTERNAL_KEY`                                                         | Chuỗi ngẫu nhiên, **giống nhau** ở server và ai-service    |
| `AI_SERVICE_URL`                                                          | Mặc định `http://localhost:8000`                                  |
| `AI_API_KEY`                                                              | Gemini API key (`AI_API_KEY1` là key dự phòng, không bắt buộc) |

Các biến còn lại đều có chú thích trong [.env.example](.env.example).

### Bước 2a. Chạy nhanh bằng Docker

```bash
RUN_SEED=1 docker compose up -d --build   # chỉ lần đầu; các lần sau: docker compose up -d
cd client && npm install && npm run dev   # http://localhost:5173
```

Lệnh trên dựng cả PostgreSQL, ai-service và backend (cổng 3001, đã migrate và nạp dữ liệu mẫu).

### Bước 2b. Chạy từng phần (để phát triển)

```bash
# 1. Database
docker compose up -d postgres

# 2. AI service – http://localhost:8000/docs
cd ai-service
python -m venv .venv
.venv\Scripts\activate                # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# data/scams_index.npz đã có sẵn; chỉ chạy lại khi sửa scams.json hoặc đổi model embedding:
# python scripts/build_index.py
uvicorn app.main:app --reload --port 8000

# 3. Backend – http://localhost:3001/docs
cd server
pnpm install
npx prisma migrate dev
pnpm run seed                         # tạo tài khoản demo minh@khoanda.vn / demo1234
pnpm run start:dev

# 4. Frontend – http://localhost:5173
cd client
npm install
npm run dev
```

Nếu cổng 8000 bị chương trình khác chiếm, chạy ai-service ở cổng khác rồi sửa `AI_SERVICE_URL` trong `server/.env`.

### *(Không bắt buộc)* Model fine-tune trên máy

Cần tải file GGUF (2,3 GB, không có trong repo) về `ai-service/models/`, rồi chạy:

```bash
cd ai-service/models
ollama create khoanda-classify -f Modelfile
```

Sau đó đặt `FALLBACK_AI_BASE_URL=http://localhost:11434/v1` và `FALLBACK_AI_MODEL=khoanda-classify` trong `ai-service/.env`.

### Chạy test

```bash
cd server && pnpm test                 # unit test backend
cd server && pnpm run test:e2e         # e2e, cần DB riêng (xem server/README.md)
cd ai-service && pytest                # test AI service (không gọi model thật)
```

### Deploy

Backend + AI service + PostgreSQL chạy trên Render ([render.yaml](render.yaml)), frontend chạy trên Netlify ([netlify.toml](netlify.toml)). Hướng dẫn từng bước: [docs/DEPLOY.md](docs/DEPLOY.md).

## 3. Công nghệ sử dụng

| Phần                  | Công nghệ                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend               | React 19, Vite 8, React Router 6, Tailwind CSS 3, PWA (`vite-plugin-pwa`)                                                                                                              |
| Backend                | NestJS 11 (TypeScript), Prisma 6, PostgreSQL 16, JWT, WebAuthn (Face ID / vân tay), Web Push, Swagger                                                                                   |
| AI service             | Python 3.11, FastAPI, Pydantic, Uvicorn, `openai` SDK (gọi Gemini qua API tương thích OpenAI), NumPy (tìm kiếm vector)                                                           |
| Mô hình AI           | Gemini Flash Lite (đọc chữ và ảnh), `gemini-embedding-001` (embedding cho RAG), `khoanda-classify` = Qwen3-4B-Instruct-2507 + LoRA (phân loại giao dịch, chạy bằng Ollama) |
| OCR                    | Tesseract.js (chạy ngay trong trình duyệt, ngôn ngữ `vie`)                                                                                                                        |
| Hạ tầng              | Docker, Docker Compose, Caddy, Render, Netlify                                                                                                                                           |
| Thanh toán (nạp ví) | Mã VietQR; webhook SePay (tuỳ chọn, mặc định là giả lập)                                                                                                                        |

## 4. Tài sản có sẵn (assets & dữ liệu)

| Tài sản                                                                                | Nguồn                                                                                                                                                                                                                                      | Dùng ở đâu                           |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Icon, avatar, minh hoạ trang landing (`client/src/assets/figma/`)                     | ⚠️ *điền nguồn: tự vẽ trên Figma / tên UI kit Figma Community + giấy phép*                                                                                                                                                     | Giao diện                               |
| Logo ngân hàng, logo MoMo                                                              | CDN công khai của VietQR (`cdn.vietqr.io`)                                                                                                                                                                                              | Màn hình chọn ngân hàng, nạp ví   |
| Font **Be Vietnam Pro**                                                            | Google Fonts (SIL Open Font License 1.1)                                                                                                                                                                                                    | Toàn bộ giao diện                     |
| Kho 100 thủ đoạn lừa đảo ([ai-service/data/scams.json](ai-service/data/scams.json)) | Tổng hợp từ cảnh báo công khai của **Bộ Công an** (59), **Cục An toàn thông tin** (23), **Ngân hàng Nhà nước Việt Nam** (16), **Ủy ban Chứng khoán Nhà nước** (2); mỗi mục ghi rõ nguồn | RAG: giải thích rủi ro, trợ lý chat |
| Dữ liệu train/eval cho fine-tune (`ai-service/data/finetune/`)                       | Tự sinh bằng script `scripts/build_classify_data.py`, <br />**không dùng giao dịch thật**                                                                                                                                     | Fine-tune `khoanda-classify`           |
| Dữ liệu demo (người dùng, giao dịch 3 tháng, kịch bản lừa)                     | Tự tạo, giả lập ([server/src/prisma/](server/src/prisma/))                                                                                                                                                                               | Seed database                            |
| Model nền Qwen3-4B-Instruct-2507                                                        | Alibaba Qwen, giấy phép Apache 2.0 (bản 4-bit của Unsloth trên Hugging Face)                                                                                                                                                           | Fine-tune                                |

## 5. Thư viện mã nguồn mở

Danh sách đầy đủ, kèm phiên bản, nằm trong [client/package.json](client/package.json), [server/package.json](server/package.json) và [ai-service/requirements.txt](ai-service/requirements.txt).

| Thư viện                                                                                          | Giấy phép                     | Vai trò                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------- |
| React, React DOM                                                                                    | MIT                             | Giao diện                                         |
| React Router                                                                                        | MIT                             | Điều hướng                                     |
| Vite, `@vitejs/plugin-react`, `vite-plugin-pwa`                                                 | MIT                             | Build, PWA                                         |
| Tailwind CSS, PostCSS, Autoprefixer                                                                 | MIT                             | CSS                                                |
| Tesseract.js                                                                                        | Apache 2.0                      | OCR trong trình duyệt                            |
| jsQR                                                                                                | Apache 2.0                      | Đọc mã QR từ camera / ảnh                     |
| qrcode                                                                                              | MIT                             | Tạo mã VietQR                                    |
| `@simplewebauthn/browser`, `@simplewebauthn/server`                                             | MIT                             | Face ID / vân tay (WebAuthn)                      |
| NestJS (`core`, `common`, `config`, `jwt`, `schedule`, `swagger`, `platform-express`) | MIT                             | Backend                                            |
| Prisma                                                                                              | Apache 2.0                      | ORM, migration                                     |
| bcrypt                                                                                              | MIT                             | Băm mật khẩu                                    |
| class-validator, class-transformer                                                                  | MIT                             | Kiểm tra dữ liệu đầu vào                     |
| web-push                                                                                            | MPL 2.0                         | Thông báo đẩy                                  |
| RxJS, reflect-metadata                                                                              | Apache 2.0                      | Dùng kèm NestJS                                  |
| Jest, Supertest, ESLint, Prettier, TypeScript                                                       | MIT / Apache 2.0                | Test, lint                                         |
| FastAPI, Uvicorn, Pydantic, pydantic-settings                                                       | MIT / BSD                       | AI service                                         |
| `openai` (Python SDK)                                                                             | Apache 2.0                      | Gọi Gemini / Ollama qua API tương thích OpenAI |
| NumPy                                                                                               | BSD                             | Tìm kiếm vector cho RAG                          |
| Pillow                                                                                              | MIT-CMU (HPND)                  | Thu nhỏ ảnh trước khi gửi model               |
| httpx, python-multipart                                                                             | BSD / Apache 2.0                | HTTP, upload file                                  |
| pytest, pytest-asyncio                                                                              | MIT / Apache 2.0                | Test AI service                                    |
| Unsloth, Hugging Face Transformers, TRL, PEFT                                                       | Apache 2.0                      | Fine-tune LoRA (chạy trên Google Colab)          |
| Ollama                                                                                              | MIT                             | Chạy model fine-tune trên máy                   |
| PostgreSQL, Caddy                                                                                   | PostgreSQL License / Apache 2.0 | Database, reverse proxy                            |

## 6. Công cụ AI đã dùng

### Trong sản phẩm

| Công cụ                                                       | Vai trò                                                                                                                                                             |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Gemini API** (`gemini-3.5-flash-lite`)         | Đọc ảnh giao dịch, ảnh lời mời và trang thanh toán; viết lời giải thích rủi ro; tổng kết tháng; trả lời trợ lý chat; phân loại giao dịch     |
| **Gemini Embedding** (`gemini-embedding-001`)           | Embedding cho kho thủ đoạn lừa đảo (RAG)                                                                                                                       |
| **`khoanda-classify`** (Qwen3-4B + LoRA, tự fine-tune) | Phân loại giao dịch vào 9 nhóm, làm tầng dự phòng khi Gemini lỗi. Độ chính xác **94,2%**, so với 81,1% của model gốc và 95,3% của Gemini.  |
| **Tesseract.js**                                          | OCR chữ tiếng Việt trong ảnh, chạy ngay trên máy người dùng                                                                                                |

### Kết quả đánh giá mô hình

Đo lại ngày 30/11/2026.

**a) Phân loại giao dịch (`/v1/classify`)**

Bộ đánh giá gồm 379 lô với 1.927 giao dịch, tự sinh và tách riêng khỏi dữ liệu train. Trong đó có 581 giao dịch của đơn vị bán hàng và 250 giao dịch của người nhận mà model chưa từng gặp khi train. Chi tiết: [FINETUNE_REPORT.md](ai-service/docs_ai/FINETUNE_REPORT.md).

| Model                                                              | Đúng nhóm    | Đơn vị lạ | Người nhận lạ | Độ trễ p50 (lô 1–5) |
| ------------------------------------------------------------------ | --------------- | ------------- | ----------------- | ------------------------ |
| Gemini 3.5 Flash Lite (API)                                        | **95,3%** | 95,9%         | 95,2%             | 0,99 s                   |
| **`khoanda-classify`** (Qwen3-4B + LoRA, chạy trên máy) | **94,2%** | 92,3%         | 94,4%             | 2,66 s                   |
| Qwen3-4B gốc, chưa fine-tune                                     | 81,1%           | 88,8%         | 61,2%             | 4,07 s                   |

- Fine-tune tăng **13,1 điểm** so với model gốc, chỉ kém Gemini 1,1 điểm. Model chạy được trên GPU laptop 4 GB, không cần internet.
- Tăng mạnh nhất ở người nhận lạ (61,2% → 94,4%): model đã học được quy tắc "chuyển cho cá nhân, không rõ mục đích thì xếp vào `transfer`, không đoán là `family`".
- Hạn chế: chậm hơn Gemini khoảng 2,5 lần, nên hiện chỉ dùng làm tầng dự phòng. Model mới được train trên khoảng 5% dữ liệu (60 bước), nên vẫn còn chỗ để cải thiện.

**b) RAG – giải thích rủi ro dựa trên kho thủ đoạn lừa đảo**

Luồng được đánh giá là `/v1/explain-risk`: tìm thủ đoạn giống nhất trong kho 100 thủ đoạn, rồi Gemini viết 1–3 câu giải thích. Bộ đánh giá gồm 43 tình huống lừa đảo thuộc 12 nhóm thủ đoạn, cộng thêm 12 câu giao dịch bình thường để kiểm tra RAG có gắn nhầm không. Đánh giá theo **4 tiêu chí**:

| # | Tiêu chí                  | Câu hỏi                                                                                     | Kết quả                                                                                                             |
| - | --------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1 | **Retrieval**         | Thủ đoạn đúng có nằm trong kết quả tìm được không?                              | Hit@1 **100%** (43/43) · MRR **1,00** · Recall@3 **95,0%**                                        |
| 2 | **Context Relevance** | Thủ đoạn được gắn vào lời giải thích có đúng với tình huống không?          | **42/42** thủ đoạn gắn vào đều đúng. Nhưng câu bình thường cũng bị gắn nhầm (xem bên dưới) |
| 3 | **Faithfulness**      | Lời giải thích có bám dữ liệu, không bịa không?                                     | **85,7%**                                                                                                      |
| 4 | **Answer Relevance**  | Lời giải thích có giúp người dùng hiểu vì sao đáng ngờ và nên làm gì không? | **4,36 / 5** · 76% câu đạt 4–5 điểm                                                                      |

Cách đo: tiêu chí 1 và 2 chấm tự động theo đáp án. Tiêu chí 3 và 4 chấm bằng LLM-as-judge (Gemini làm giám khảo, có hướng dẫn chấm cụ thể). Lời giải thích được sinh với cấu hình thật, ngân sách 3,6 giây: độ trễ p50 2,2 giây, p95 3,4 giây; 1/43 câu quá giờ và chuyển sang nội dung dự phòng.

**Retrieval: so sánh hai cách tìm**

| Chỉ số                                 | Embedding (`gemini-embedding-001`, đang dùng) | Từ khoá (dự phòng khi embedding lỗi) |
| ---------------------------------------- | ------------------------------------------------- | ----------------------------------------- |
| Hit@1                                    | 100%                                              | 100%                                      |
| Recall@3                                 | 95,0%                                             | 93,8%                                     |
| Điểm của kết quả đúng (trung vị) | 0,835                                             | 1,00                                      |
| Điểm cao nhất ở câu bình thường  | 0,697                                             | 0,58                                      |

**Nhận xét và hướng cải thiện**

- **Tìm thủ đoạn rất tốt.** Cả hai cách tìm đều xếp thủ đoạn đúng lên đầu ở mọi câu thử. Lưu ý: bộ câu thử do nhóm tự viết, mô tả khá rõ ràng, nên con số thực tế với câu chữ của người dùng thật có thể thấp hơn.
- **Ngưỡng gắn thủ đoạn cần nâng.** Với embedding, câu bình thường vẫn đạt điểm cao. Ví dụ "đóng học phí học kỳ 2 cho con" khớp "giả mạo thu học phí" với điểm 0,697, vượt ngưỡng 0,55 đang dùng. Cả 12/12 câu bình thường đều vượt ngưỡng này. Ngưỡng **0,72** tách được hoàn toàn trên bộ thử: giữ 43/43 câu lừa đảo (thấp nhất 0,751) và loại 12/12 câu bình thường. Trong app, rủi ro thấp hơn mức này gợi ý, vì RAG chỉ chạy khi luật của backend đã đánh dấu giao dịch đáng ngờ.
- **Faithfulness: 5/6 lỗi cùng một nguyên nhân.** Prompt đưa ví dụ lời khuyên "gọi lại cho người quen qua số đã biết", và model chép ví dụ này vào cả những tình huống không hợp, như lừa cọc thuê nhà hay hỏi mã OTP. Lỗi còn lại: model hiểu nội dung ghi chú thành "bạn đang chuyển 2.000.000đ". Không có câu nào bịa số tiền, vì lớp chặn bằng code loại mọi con số không có trong dữ liệu.
- **Answer Relevance: lời khuyên còn chung chung.** Những câu được 2–3 điểm thường kết thúc bằng "chờ thêm một chút", quá nhẹ so với tình huống lừa rõ ràng. Hướng sửa: đưa thêm phần "cách xử lý" (`whatToDo`) của thủ đoạn tìm được vào prompt, để lời khuyên đúng với từng thủ đoạn.
- **Hạn chế của cách đo:** giám khảo cũng là Gemini nên có thể thiên vị; bộ thử còn nhỏ (43 câu).

Báo cáo RAG đầu tiên (ngày 21/11, chỉ đo bằng từ khoá): [RAG_EVAL_REPORT.md](ai-service/docs_ai/RAG_EVAL_REPORT.md).

### Trong quá trình phát triển

| Công cụ                                                 | Dùng để                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| **Claude Code** (Anthropic)                         | Hỗ trợ viết code, viết test, review, debug và viết tài liệu |
| **Google Colab** (GPU Tesla T4) + **Unsloth** | Fine-tune LoRA cho model phân loại                                |
| **Kiro** và **Amazon Q Developer** (AWS)     | Kiểm thử: chạy thử các luồng, tìm lỗi, đề xuất test case |

Mọi code do AI hỗ trợ viết đều được thành viên nhóm đọc lại và review, chạy test và tự commit.
