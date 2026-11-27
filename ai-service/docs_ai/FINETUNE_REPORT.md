# Báo cáo fine-tune `classify` — model `khoanda-classify`

**Ngày:** 27/11/2026
**Bài toán:** `/v1/classify` xếp giao dịch ví vào 1 trong 9 nhóm (`food`, `shopping`, `bills`, `transport`, `family`, `entertainment`, `health`, `transfer`, `other`). Model nhận cả lô giao dịch, trả JSON `{"results": [{id, category, confidence}]}`.
**Mục tiêu:** có một model chạy trên máy (Ollama) làm **tầng dự phòng** khi Gemini lỗi hoặc hết quota, không cần internet.
**Kết luận ngắn:** fine-tune 60 bước đưa Qwen3-4B từ **81,1% lên 94,2%** đúng nhóm, gần bằng Gemini (95,3%). Độ chính xác đủ dùng; **độ trễ chưa đủ** để vừa ngân sách 3 giây, cần thêm vài thay đổi ở AI service (mục 6).

---

## 1. Dữ liệu

Sinh bằng `scripts/build_classify_data.py` (seed 42), không dùng giao dịch thật.

| | Train | Eval |
|---|---|---|
| Số mẫu (mỗi mẫu = 1 lô) | 10.000 | 600 |
| Số giao dịch | — | 6.339 |
| Kích thước lô | 1–50 (8% là 1, 30% là 2–5, 35% là 6–12, 20% là 13–25, 7% là 26–50) | như train |

- **System prompt** giống hệt lúc chạy thật: `app/prompts/classify.md` + chỉ dẫn schema của `LLMClient.chat_json`.
- **Đơn vị lạ:** 21 đơn vị chỉ có trong eval (`EVAL_ONLY_MERCHANTS`, vd `BITI'S`, `CINESTAR`, `BENH VIEN HOAN MY`), chiếm khoảng 40% giao dịch của đơn vị trong eval.
- **Tên người lạ:** 6 tên riêng chỉ có trong eval, để đo `family` / `transfer` khi gặp người chưa thấy.
- **Biến thể như dữ liệu thật:** viết hoa/thường, tiền tố `CN`, `SHOP`, hậu tố chi nhánh, nội dung không dấu, tiền tố ngân hàng (`MBVCB.`, `IBFT`), lỗi gõ đảo ký tự, nội dung trống.
- Không có mẫu trùng giữa train và eval (kiểm theo nội dung user).

## 2. Huấn luyện

| Mục | Giá trị |
|---|---|
| Model gốc | `unsloth/Qwen3-4B-Instruct-2507` (nạp 4-bit) |
| Phương pháp | LoRA (QLoRA), Unsloth + TRL `SFTTrainer` |
| LoRA | `r=32`, `alpha=32`, `dropout=0`, `bias=none`; 7 lớp `q,k,v,o,gate,up,down_proj` |
| `max_seq_length` | **2048** |
| Bước train | **60** (`max_steps`), lô hiệu dụng 8 (2 × gradient accumulation 4) → khoảng **480 mẫu, ~5% tập train** |
| Optimizer | `adamw_8bit`, lr `2e-4`, linear, warmup 5 bước, weight decay 0,001 |
| Loss | chỉ trên câu trả lời của assistant (`train_on_responses_only`) |
| `random_state` | 3407 |
| Phần cứng | Google Colab, Tesla T4 15 GB |
| Thư viện | Unsloth 2026.11.12, Transformers 4.57.6, Torch 2.14.1+cu130 |
| Xuất | GGUF `q4_k_m`, 2,33 GB → Ollama `khoanda-classify` (`models/Modelfile`, `num_ctx 2048`, chạy 100% trên GPU RTX 3050 Laptop 4 GB) |
| Log loss / thời gian train | **không lưu** (output của ô train bị mất) |

**Hai giới hạn của lần train này:**
1. Chỉ dùng ~5% dữ liệu (chưa tới 1 epoch). Kết quả ở mục 4 là của 480 mẫu; nhiều khả năng còn tăng nếu train đủ.
2. `max_seq_length = 2048` nên khoảng 10% mẫu train (1.013 mẫu có ≥ 24 giao dịch) dài hơn giới hạn và **bị cắt mất phần cuối câu trả lời** khi train.

## 3. Cách chấm

Script: `scripts/eval_classify.py`. Kết quả thô từng mẫu: `data/finetune/eval_results/*.jsonl`.

- Gửi đúng system + user của mẫu eval; Ollama gọi API gốc với `format: json`, `temperature 0`, `num_ctx 2048` (như Modelfile); Gemini gọi qua API tương thích OpenAI với `response_format: json_object`, `reasoning_effort: minimal`.
- Chấm **như lúc chạy thật** (`app/services/classify.py`): nhóm lạ → `other`; giao dịch model bỏ sót tính là sai.
- Cột "bỏ qua lỗi định dạng": gỡ các lớp bọc JSON sai (vd `{"_ClassifyOut": {...}}`) rồi mới chấm, để tách "hiểu nội dung" khỏi "theo định dạng".
- **Chỉ chấm lô ≤ 10 giao dịch** (379/600 mẫu, 1.927 giao dịch): đây là giới hạn dự kiến cho model chạy trên máy (mục 5), và lô lớn hơn vượt `num_ctx 2048`.
- Cả 4 model chấm trên **cùng 379 mẫu**. Gemini là `gemini-3.5-flash-lite`, giãn nhịp 10 lời gọi/phút.

Chạy lại:
```bash
python scripts/eval_classify.py ollama khoanda-classify --max-batch 10
python scripts/eval_classify.py ollama qwen3:4b-instruct-2507-q4_K_M --name qwen3-4b-base --max-batch 10
python scripts/eval_classify.py gemini --name gemini --max-batch 10 --rpm 10
python scripts/eval_classify.py report --common
```

## 4. Kết quả

### 4.1 Tổng quan

| Model | Đúng nhóm | Bỏ qua lỗi định dạng | Đơn vị lạ (581 gd) | Tên người lạ (250 gd) | JSON hợp lệ | Bỏ sót dòng |
|---|---|---|---|---|---|---|
| Gemini 3.5 Flash Lite | **95,3%** | 95,3% | 95,9% | 95,2% | 100% | 0% |
| **khoanda-classify (Qwen3-4B + LoRA)** | **94,2%** | 94,2% | 92,3% | 94,4% | 100% | 0% |
| Qwen3-4B-Instruct-2507 gốc | 81,1% | 81,1% | 88,8% | 61,2% | 99,7% | 0,3% |
| Qwen2.5-3B-Instruct gốc (tham khảo) | 0,0% | 61,0% | — | — | 100% | 100% |

- Fine-tune **+13,1 điểm** so với model gốc, chỉ kém Gemini 1,1 điểm.
- Tăng nhiều nhất ở **tên người lạ: 61,2% → 94,4%**. Model gốc hay xếp chuyển khoản cho người không quen thành `family`; sau fine-tune đã nắm quy tắc "người nhận là cá nhân, không rõ mục đích → `transfer`".
- Đơn vị lạ tăng ít hơn (88,8% → 92,3%) và thấp hơn Gemini 3,6 điểm: phần này cần kiến thức về thương hiệu, model nhỏ biết ít hơn.
- Qwen2.5-3B gốc trả JSON hợp lệ nhưng **sai cấu trúc toàn bộ** (bọc trong tên class của schema), nên chạy thật thì mọi giao dịch thành `other`. Kể cả bỏ qua lỗi đó cũng chỉ đúng 61%, kém Qwen3-4B gốc 20 điểm → giữ Qwen3-4B làm model nền.

### 4.2 Theo từng nhóm

| Model | bills | entertainment | family | food | health | other | shopping | transfer | transport |
|---|---|---|---|---|---|---|---|---|---|
| Gemini | 99,5% | 100% | 98,2% | 99,5% | 100% | **69,1%** | 91,5% | 93,7% | 99,0% |
| khoanda-classify | 99,0% | 97,8% | 92,7% | 94,8% | 96,0% | 83,8% | 88,6% | 95,3% | 99,0% |
| Qwen3-4B gốc | 91,1% | 97,1% | 82,4% | 86,3% | 94,4% | 75,7% | 81,9% | **44,1%** | 88,7% |

Nhầm nhiều nhất (đáp án → model trả):
- **Gemini:** other→bills 19, other→transfer 17, shopping→food 16
- **khoanda-classify:** shopping→food 25, food→family 14, other→transfer 13, family→transfer 11
- **Qwen3-4B gốc:** transfer→family 59, transfer→entertainment 26, transfer→other 20

### 4.3 Độ trễ (RTX 3050 Laptop 4 GB, Ollama, giây)

| Model | Lô 1–5: p50 / p95 | Lô 6–10: p50 / p95 |
|---|---|---|
| Gemini (gọi từ Việt Nam) | 0,99 / 1,35 | 1,32 / 1,90 |
| khoanda-classify | 2,66 / 8,22 | 5,35 / 22,60 |
| Qwen3-4B gốc | 4,07 / 7,73 | 10,67 / 14,93 |
| Qwen2.5-3B gốc | 2,54 / 4,13 | 5,95 / 7,68 |

Thời gian gần như tỉ lệ với số token đầu ra (khoảng 17 token/giây trên GPU này). Mỗi giao dịch tốn khoảng 30 token đầu ra, phần lớn để **chép lại `id` dài ~25 ký tự**. p95 cao của `khoanda-classify` ở lô 6–10 đến từ vài lần model sinh dài hơn bình thường.

## 5. Phát hiện khác

**Lô lớn vượt `num_ctx`.** Chạy thử 20 mẫu đủ kích thước (không giới hạn lô):

| Lô | Token vào | Token ra | Kết quả |
|---|---|---|---|
| 1–20 | 660–1.490 | 30–560 | đúng 95–100% |
| 31 | 1.918 | 580 | vượt 2.048 → dừng giữa chừng, **bỏ sót 9/31 dòng** |
| 44 | > 2.048 | — | Ollama trả **400 Bad Request** |

Ước lượng: token vào ≈ 630 + 30 × số giao dịch, token ra ≈ 30 × số giao dịch → vượt 2.048 từ khoảng **23–24 giao dịch**. Cùng giới hạn này cũng làm khoảng 10% mẫu train bị cắt (mục 2).

**Nhãn mơ hồ trong data.** Một phần lỗi không phải do model:
- `ANNAM GOURMET` (cửa hàng thực phẩm) gắn nhãn `shopping`; Gemini và `khoanda-classify` đều trả `food`, có lý.
- Nội dung chọn ngẫu nhiên, không theo đơn vị: `ANNAM GOURMET` + "mua giay".
- Cổng thanh toán `NAPAS 247`, `PAYOO`, `VNPAY QR` gắn `other`, nhưng nội dung `TT HD …` (thanh toán hoá đơn) thì trả `bills` cũng hợp lý.

Vì vậy tỉ lệ đúng thật cao hơn số trong bảng một chút, nhất là ở `other` và `shopping`.

## 6. Kiến nghị dùng trong AI service (ngày 27/11)

Độ chính xác đã đủ cho tầng dự phòng. Để vừa thời gian:

1. **Đổi `id` thành "1", "2", …** trước khi gửi model rồi đổi lại khi nhận: giảm khoảng một nửa token đầu ra, tức giảm gần một nửa độ trễ.
2. **Chia lô tối đa ~5 giao dịch** khi chạy model trên máy (p50 hiện tại 2,7 giây ở lô 1–5).
3. **Thời gian chờ riêng cho tầng dự phòng** (khoảng 8–10 giây), không dùng chung `llm_call_timeout_seconds = 3`. Backend cũng cần biết classify có thể chậm hơn khi chạy dự phòng; classify không chặn luồng chuyển tiền nên chấp nhận được.
4. Đặt `OLLAMA_KEEP_ALIVE=-1` để không mất khoảng 12 giây nạp model ở lần gọi đầu.
5. Chỉ dùng `khoanda-classify` cho `classify`. Các endpoint khác vẫn đi Gemini → Gemini key thứ hai → câu trả lời dự phòng của backend.

## 7. Bản v2 (sau 3/12)

- Train lại từ Qwen3-4B gốc, **đủ 1 epoch** (~1.250 bước), `max_seq_length = 4096`, `logging_steps = 10` và lưu checkpoint lên Drive. Đặt tên `khoanda-classify:v2`, chấm bằng đúng lệnh ở mục 3 rồi mới đổi sang dùng.
- Sửa bộ sinh data (không sửa tay file `.jsonl`): chuyển `ANNAM GOURMET` sang `food`; chọn nội dung theo loại đơn vị; thêm quy tắc cho cổng thanh toán vào prompt. Sửa prompt thì sinh lại toàn bộ train, **giữ nguyên `classify_eval.jsonl`** (hoặc tạo eval mới và chấm lại cả v1 trên đó).
- Nếu prompt đổi sang id ngắn (mục 6.1), sinh lại data theo định dạng mới để model học đúng cách chạy thật.
- Đã thử train trên Qwen2.5-3B (adapter `classify_lora.zip` ngày 27/11) nhưng chưa xuất GGUF nên chưa chấm. Model gốc 3B kém 4B 20 điểm nên không ưu tiên.

## 8. File

| File | Ở đâu |
|---|---|
| Data | `data/finetune/classify_{train,eval}.jsonl` (trong repo) |
| Script sinh data / chấm | `scripts/build_classify_data.py`, `scripts/eval_classify.py` |
| Kết quả chấm thô | `data/finetune/eval_results/*.jsonl` |
| Adapter LoRA v1 | `data/finetune/classify_lora/` (file `adapter_model.safetensors` không commit) |
| GGUF v1 (SHA-256 `f368730b7091…`) | Google Drive `MyDrive/Models/Qwen3-4B-Instruct-2507.Q4_K_M.gguf`; trên máy đặt tên `models/khoanda-classify-Q4_K_M.gguf` |
| Modelfile | `models/Modelfile` → `ollama create khoanda-classify -f Modelfile` |
