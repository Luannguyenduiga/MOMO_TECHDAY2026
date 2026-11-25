# AI service – Python FastAPI

Microservice AI của Khoan Đã. **Chỉ backend NestJS gọi vào**, không mở ra internet.
Đặc tả: phần "API nội bộ" trong [../docs/API.md](../docs/API.md) · Swagger khi chạy: `http://localhost:8000/docs`

## Nhiệm vụ

| Endpoint                | Việc                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `/v1/extract`         | VLM đọc ảnh lịch sử giao dịch, lời mời, trang thanh toán thành dữ liệu có cấu trúc       |
| `/v1/explain-risk`    | LLM viết lời giải thích 1–3 câu từ các lý do backend đưa sang, kèm thủ đoạn giống nhất |
| `/v1/rag/search`      | Tìm thủ đoạn lừa đảo giống nhất trong kho                                                      |
| `/v1/classify`        | Phân loại giao dịch mà luật của backend chưa nhận ra                                            |
| `/v1/summarize-month` | Viết tổng kết tháng từ số liệu backend đã tính                                                |
| `/v1/chat`            | Trả lời câu hỏi tài chính, **chỉ dựa trên `context`** backend gửi                     |

## Công nghệ

| Mục           | Công nghệ                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------- |
| Framework      | FastAPI, Pydantic, Uvicorn                                                                    |
| Gọi mô hình | `openai` SDK trỏ tới dịch vụ tương thích OpenAI (Gemini làm chính; Ollama trên máy khi phát triển và làm dự phòng)                 |
| VLM            | Qwen-VL                                                                                       |
| LLM            | Qwen / Llama mã nguồn mở                                                                   |
| Embedding      | `bge-m3` hoặc `multilingual-e5` qua API                                                  |
| RAG            | Kho thủ đoạn ~50–100 mục, embedding tính sẵn, tìm bằng cosine trong bộ nhớ (numpy) |

## Chạy ở máy cá nhân

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate          # Windows; macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env         # điền giá trị
python scripts/build_index.py   # tính embedding cho kho thủ đoạn → data/scams_index.npz
uvicorn app.main:app --reload --port 8000
```

## Cấu trúc thư mục

```
ai-service/
├── app/
│   ├── main.py            # khởi tạo FastAPI, kiểm tra X-Internal-Key, lỗi model → 502
│   ├── config.py          # đọc .env
│   ├── schemas.py         # kiểu dữ liệu Pydantic của cả 7 endpoint
│   ├── llm/               # LLM: gọi model chữ, ảnh, embedding; retry, dự phòng
│   │   └── client.py
│   ├── rag/               # RAG: kho thủ đoạn và tìm kiếm
│   │   ├── corpus.py      # đọc, kiểm data/scams.json
│   │   └── search.py      # (sắp làm) cosine numpy + dự phòng từ khoá
│   ├── vision/            # đọc ảnh (VLM Gemini); OCR chữ chạy ở client bằng Tesseract.js
│   │   ├── image.py       # (sắp làm) thu nhỏ ảnh ≤ 1280px, chỉ trong bộ nhớ
│   │   └── extract.py     # (sắp làm) trích dữ liệu theo kind
│   ├── routers/           # (sắp làm) rag, explain, classify, extract, summarize, chat
│   └── prompts/           # (sắp làm) prompt từng tác vụ (tiếng Việt)
├── data/
│   ├── scams.json         # kho thủ đoạn: tiêu đề, dấu hiệu, cách xử lý, nguồn, link
│   └── scams_index.npz    # embedding tính sẵn
├── scripts/
│   └── build_index.py     # tính embedding cho kho → scams_index.npz
├── tests/                 # pytest, mock model; chia theo llm/, rag/, ...
└── requirements.txt
```

## Chạy test

Từ `ai-service/`, chạy:

```bash
python scripts/run_tests.py
python scripts/run_tests.py tests/rag -q
```

Cache pytest nằm trong `.artifacts/pytest-cache/`; cache Python nằm trong
`.artifacts/python-cache/`. Thư mục `.artifacts/` được bỏ qua bởi Git và Docker.
Dùng lệnh trên để tránh sinh `__pycache__/` rải trong mã nguồn khi chạy test.
Nếu chạy trực tiếp `python -m pytest`, chỉ cache pytest được gom tự động.

## Nguyên tắc

- Mọi đầu ra dùng **JSON có cấu trúc** (structured output), kiểm bằng Pydantic. Sai định dạng thì thử lại một lần, vẫn sai thì trả lỗi để backend dùng dự phòng.
- **Không tự tạo con số tài chính.** Chỉ diễn giải số liệu trong `stats` / `context`.
- Mỗi kết quả RAG phải kèm `source`.
- Ảnh chỉ xử lý trong bộ nhớ, không lưu xuống đĩa.
