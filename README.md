# Khoan Đã – Ví điện tử cảnh báo lừa đảo trước khi chuyển tiền

Bài dự thi **MoMo TechDay 2026**.

**Khoan Đã** là một ví điện tử giả lập. Mỗi lần người dùng chuyển tiền, hệ thống chấm rủi ro: kiểm tra tài khoản nhận đã từng bị báo cáo chưa, nội dung có dấu hiệu hối thúc không, số tiền có bất thường không… Nếu rủi ro cao, app **dừng lại một nhịp**, dùng AI giải thích bằng tiếng Việt vì sao đáng ngờ và đưa ra thủ đoạn lừa đảo giống nhất trong kho dữ liệu chính thống. Ngoài ra còn có kiểm tra nhanh ảnh, mã QR, đường link; két an toàn; ngân sách tháng; và trợ lý hỏi đáp chi tiêu.

---

## 1. Cách chạy sản phẩm

### Cách cài đặt

**Yêu cầu:**

- Node.js 20+, `pnpm` (cho server), `npm` (cho client)
- Python 3.11
- Docker (để chạy PostgreSQL)
- Một Gemini API key, lấy miễn phí ở [aistudio.google.com](https://aistudio.google.com)
- *(Không bắt buộc)* [Ollama](https://ollama.com), nếu muốn chạy model fine-tune trên máy

**Bước 1. Tạo file cấu hình**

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

**Bước 2. Cài thư viện** *(nếu chạy nhanh bằng Docker thì chỉ cần cài cho client)*

```bash
# AI service
cd ai-service
python -m venv .venv
.venv\Scripts\activate                # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# data/scams_index.npz đã có sẵn; chỉ chạy lại khi sửa scams.json hoặc đổi model embedding:
# python scripts/build_index.py

# Backend
cd server
pnpm install

# Frontend
cd client
npm install
```

**Bước 3. Khởi tạo database** *(Docker đã tự làm bước này khi chạy với `RUN_SEED=1`)*

```bash
docker compose up -d postgres
cd server
npx prisma migrate dev
pnpm run seed                         # tạo tài khoản demo minh@khoanda.vn / demo1234
```

**(Không bắt buộc) Model fine-tune trên máy:** tải file GGUF (2,3 GB, không có trong repo) về `ai-service/models/`, rồi chạy:

```bash
cd ai-service/models
ollama create khoanda-classify -f Modelfile
```

Sau đó đặt `FALLBACK_AI_BASE_URL=http://localhost:11434/v1` và `FALLBACK_AI_MODEL=khoanda-classify` trong `ai-service/.env`.

### Cách khởi chạy

**Cách 1. Chạy nhanh bằng Docker**

```bash
RUN_SEED=1 docker compose up -d --build   # chỉ lần đầu; các lần sau: docker compose up -d
cd client && npm install && npm run dev   # http://localhost:5173
```

Lệnh trên dựng cả PostgreSQL, ai-service và backend (cổng 3001, đã migrate và nạp dữ liệu mẫu).

**Cách 2. Chạy từng phần (để phát triển)**, mỗi phần một cửa sổ terminal, sau khi đã cài đặt ở trên:

```bash
docker compose up -d postgres                                  # Database
cd ai-service && uvicorn app.main:app --reload --port 8000     # AI service – http://localhost:8000/docs (nhớ kích hoạt .venv)
cd server && pnpm run start:dev                                # Backend    – http://localhost:3001/docs
cd client && npm run dev                                       # Frontend   – http://localhost:5173
```

Nếu cổng 8000 bị chương trình khác chiếm, chạy ai-service ở cổng khác rồi sửa `AI_SERVICE_URL` trong `server/.env`.

**Chạy test:**

```bash
cd server && pnpm test                 # unit test backend
cd server && pnpm run test:e2e         # e2e, cần DB riêng (xem server/README.md)
cd ai-service && pytest                # test AI service (không gọi model thật)
```

### Link sản phẩm trực tuyến

| Thành phần          | Link                                   |
| --------------------- | -------------------------------------- |
| Web app (Netlify)     | https://khoanda.netlify.app/           |
| Backend API + Swagger | https://khoanda-api.onrender.com/docs  |
| AI service            | https://khoanda-ai.onrender.com/health |

**Tài khoản demo:** `minh@khoanda.vn` / `demo1234`. Tài khoản đã có sẵn 3 tháng giao dịch và các kịch bản lừa đảo mẫu.

**Tài khoản thử thêm:**

| Tài khoản | Email                 | Mật khẩu   |
| ----------- | --------------------- | ------------ |
| Thử 1      | `test@gmail.com`    | `Test@123` |
| Thử 2      | `test123@gmail.com` | `Test123@` |

> Backend và AI service chạy trên gói free của Render: nếu lâu không có người dùng, service sẽ ngủ và lần mở đầu tiên mất 30–60 giây. Trong lúc AI chưa sẵn sàng, app vẫn chạy và dùng nội dung dự phòng.

Deploy: backend + AI service + PostgreSQL chạy trên Render ([render.yaml](render.yaml)), frontend chạy trên Netlify ([netlify.toml](netlify.toml)). Hướng dẫn từng bước: [docs/DEPLOY.md](docs/DEPLOY.md).

## 2. Công nghệ sử dụng

- **Frontend:** React 19, Vite 8, React Router 6, Tailwind CSS 3, PWA (`vite-plugin-pwa`), Tesseract.js (OCR tiếng Việt chạy trong trình duyệt), jsQR, WebAuthn (Face ID / vân tay)
- **Backend:** NestJS 11 (TypeScript), JWT, WebAuthn, Web Push, Swagger; AI service viết bằng Python 3.11 + FastAPI, Pydantic, Uvicorn, NumPy (tìm kiếm vector)
- **Database:** PostgreSQL 16, Prisma 6 (ORM, migration)
- **AI Model/API:** Google Gemini API: Gemini Flash Lite (đọc chữ và ảnh, giải thích rủi ro, trợ lý chat, phân loại) và `gemini-embedding-001` (embedding cho RAG); `khoanda-classify` = Qwen3-4B-Instruct-2507 + LoRA tự fine-tune (phân loại giao dịch, chạy bằng Ollama)
- **Hạ tầng:** Docker, Docker Compose, Caddy, Render, Netlify
- **Thanh toán (nạp ví):** mã VietQR; webhook SePay (tuỳ chọn, mặc định là giả lập)

**Kiến trúc:**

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

## 3. Tài sản có sẵn & công cụ sử dụng

### Thư viện mã nguồn mở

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

### API

| API                                                | Dùng để                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Google Gemini API (`gemini-3.5-flash-lite`)      | Đọc ảnh, giải thích rủi ro, tổng kết tháng, trợ lý chat, phân loại giao dịch |
| Gemini Embedding API (`gemini-embedding-001`)    | Embedding cho kho thủ đoạn lừa đảo (RAG)                                             |
| VietQR (`cdn.vietqr.io`)                         | Logo ngân hàng, logo MoMo; chuẩn mã VietQR để nạp ví                               |
| SePay webhook                                      | Nhận thông báo nạp tiền (tuỳ chọn, mặc định là giả lập)                       |
| Web Push, WebAuthn (API chuẩn của trình duyệt) | Thông báo đẩy; xác thực bằng Face ID / vân tay                                     |

### Công cụ AI

**Trong sản phẩm:**

| Công cụ                                                       | Vai trò                                                                                                                                                             |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Gemini API** (`gemini-3.5-flash-lite`)         | Đọc ảnh giao dịch, ảnh lời mời và trang thanh toán; viết lời giải thích rủi ro; tổng kết tháng; trả lời trợ lý chat; phân loại giao dịch     |
| **Gemini Embedding** (`gemini-embedding-001`)           | Embedding cho kho thủ đoạn lừa đảo (RAG)                                                                                                                       |
| **`khoanda-classify`** (Qwen3-4B + LoRA, tự fine-tune) | Phân loại giao dịch vào 9 nhóm, làm tầng dự phòng khi Gemini lỗi. Độ chính xác **94,2%**, so với 81,1% của model gốc và 95,3% của Gemini.  |
| **Tesseract.js**                                          | OCR chữ tiếng Việt trong ảnh, chạy ngay trên máy người dùng                                                                                                |

**Trong quá trình phát triển:**

| Công cụ                                                 | Dùng để                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| **Claude Code** (Anthropic)                         | Hỗ trợ viết code, viết test, review, debug và viết tài liệu |
| **Google Colab** (GPU Tesla T4) + **Unsloth** | Fine-tune LoRA cho model phân loại                                |
| **Kiro** và **Amazon Q Developer** (AWS)     | Kiểm thử: chạy thử các luồng, tìm lỗi, đề xuất test case |

Mọi code do AI hỗ trợ viết đều được thành viên nhóm đọc lại và review, chạy test và tự commit.

**Kết quả đánh giá mô hình:**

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

Luồng được đánh giá là `/v1/explain-risk`: tìm thủ đoạn giống nhất trong kho 100 thủ đoạn, rồi Gemini viết 1–3 câu giải thích. Bộ đánh giá gồm 43 tình huống lừa đảo thuộc 12 nhóm thủ đoạn, cộng thêm 12 câu giao dịch bình thường để kiểm tra RAG có gắn nhầm không. Đánh giá theo **4 tiêu chí**, đo hai lần: trước và sau khi sửa (01/12/2026).

| # | Tiêu chí                  | Câu hỏi                                                                                                    | Lần 1 (30/11)                                                                               | **Sau khi sửa (01/12)**                                                       |
| - | --------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1 | **Retrieval**         | Thủ đoạn đúng có nằm trong kết quả tìm được không?                                             | Hit@1 100% · MRR 1,00 · Recall@3 95,0%                                                     | **Hit@1 100% · MRR 1,00 · Recall@3 95,0%**                                   |
| 2 | **Context Relevance** | Thủ đoạn được gắn vào có đúng tình huống không? Câu bình thường có bị gắn nhầm không? | Câu lừa đảo gắn đúng 43/43, nhưng câu bình thường bị gắn nhầm **12/12** | **Câu lừa đảo gắn đúng 43/43, câu bình thường bị gắn nhầm 0/12** |
| 3 | **Faithfulness**      | Lời giải thích có bám dữ liệu, không bịa không?                                                    | 85,7% (36/42)                                                                                | **100% (41/41)**                                                               |
| 4 | **Answer Relevance**  | Lời giải thích có giúp người dùng hiểu vì sao đáng ngờ và nên làm gì không?                | 4,36 / 5                                                                                     | **5,0 / 5**                                                                    |

Cách đo: tiêu chí 1 và 2 chấm tự động theo đáp án ([scripts/eval_rag.py](ai-service/scripts/eval_rag.py)). Tiêu chí 3 và 4 chấm bằng LLM-as-judge, Gemini làm giám khảo theo hướng dẫn chấm cụ thể ([scripts/eval_explain_risk.py](ai-service/scripts/eval_explain_risk.py)); kết quả từng câu nằm trong [data/rag_eval/](ai-service/data/rag_eval/). Lời giải thích được sinh với cấu hình thật, ngân sách 3,6 giây: độ trễ p50 2,0 giây, p95 3,2 giây. Có 2/43 câu quá giờ; khi đó backend dùng câu giải thích soạn sẵn nên người dùng vẫn nhận được cảnh báo.

**Retrieval: so sánh hai cách tìm**

| Chỉ số                                | Embedding (`gemini-embedding-001`) | Từ khoá (dự phòng khi embedding lỗi) |
| --------------------------------------- | ------------------------------------ | ----------------------------------------- |
| Hit@1                                   | 100%                                 | 100%                                      |
| Recall@3                                | 95,0%                                | 93,8%                                     |
| Điểm của kết quả đúng            | thấp nhất 0,751 · trung vị 0,835 | trung vị 1,00                            |
| Điểm cao nhất ở câu bình thường | 0,697                                | 0,58                                      |
| Ngưỡng gắn thủ đoạn               | **0,72**                       | 0,55                                      |

### Dataset

| Dataset                                                                                  | Nguồn                                                                                                                                                                                                                                      | Dùng ở đâu                           |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Kho 100 thủ đoạn lừa đảo ([ai-service/data/scams.json](ai-service/data/scams.json)) | Tổng hợp từ cảnh báo công khai của **Bộ Công an** (59), **Cục An toàn thông tin** (23), **Ngân hàng Nhà nước Việt Nam** (16), **Ủy ban Chứng khoán Nhà nước** (2); mỗi mục ghi rõ nguồn | RAG: giải thích rủi ro, trợ lý chat |
| Dữ liệu train/eval cho fine-tune <br />(`ai-service/data/finetune/`)                 | Tự sinh bằng script`scripts/build_classify_data.py`, **không dùng giao dịch thật**                                                                                                                                            | Fine-tune `khoanda-classify`           |
| Bộ đánh giá RAG ([ai-service/data/rag_eval/](ai-service/data/rag_eval/))              | Tự xây: 43 tình huống lừa đảo thuộc 12 nhóm + 12 câu giao dịch bình thường                                                                                                                                                    | Đánh giá RAG                          |
| Dữ liệu demo (người dùng, giao dịch 3 tháng, kịch bản lừa)                     | Tự tạo, giả lập ([server/src/prisma/](server/src/prisma/))                                                                                                                                                                               | Seed database                            |

### Tài nguyên khác

| Tài nguyên                                                               | Nguồn                                                                                  | Dùng ở đâu                         |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------- |
| Icon, avatar, minh hoạ trang landing <br />(`client/src/assets/figma/`) | Nhóm tự thiết kế trên Figma                                                        | Giao diện                             |
| Logo ngân hàng, logo MoMo                                                | CDN công khai của VietQR (`cdn.vietqr.io`)                                          | Màn hình chọn ngân hàng, nạp ví |
| Font **Be Vietnam Pro**                                              | Google Fonts (SIL Open Font License 1.1)                                                | Toàn bộ giao diện                   |
| Model nền Qwen3-4B-Instruct-2507                                          | Alibaba Qwen, giấy phép Apache 2.0 <br />(bản 4-bit của Unsloth trên Hugging Face) | Fine-tune `khoanda-classify`         |
| Google Colab (GPU Tesla T4)                                                | Google                                                                                  | Môi trường fine-tune                |
