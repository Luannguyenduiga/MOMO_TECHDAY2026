# Kế hoạch tiếp theo: 26/11 → nộp bài 3/12/2026

Cập nhật: 26/11/2026. Kế hoạch trước của AI: [ai-service/docs_ai/KE_HOACH_AI_2_NGAY.md](../ai-service/docs_ai/KE_HOACH_AI_2_NGAY.md).

## 0. Tình hình hiện tại

| Phần | Trạng thái |
|---|---|
| AI service | Đủ 7/7 endpoint chạy Gemini, đã merge vào `main`. Độ trễ đo thật 0,8–1,8s. 92 test đều qua |
| RAG | 100 thủ đoạn, tìm bằng embedding, dự phòng bằng từ khoá |
| Fine-tune `classify` | Đã có data (10.000 train / 600 eval), LoRA Qwen3-4B, GGUF Q4_K_M. Model `khoanda-classify` chạy trên Ollama, 100% GPU, lô 5 giao dịch khoảng 2s. **Chưa chấm đủ tập eval, chưa nối vào AI service** |
| Backend | Đủ module (auth, wallet, transfers, risk, vault, quick-check, insights, assistant, reports, notifications). Đã có client gọi AI kèm dự phòng |
| Frontend | ⚠️ Trong repo `client/` mới có `README.md`, chưa có code và chưa có nhánh FE trên remote. **Cần xác nhận ngay FE đang làm ở đâu.** Đây là rủi ro lớn nhất |
| Deploy | Chưa. Dự kiến thuê VPS clouding.vn gói **Linux VPS 4** (2 vCPU / 4 GB / 60 GB, 299.000đ/tháng) |

**Nguyên tắc ưu tiên:** demo chạy trọn các luồng A–D trên VPS quan trọng hơn mọi tính năng mới. Tính năng mới chỉ làm khi luồng chính đã ổn.

---

## 1. Lịch theo ngày

### Thứ Năm 26/11: chốt fine-tune (AI)

Nhánh: `train/finetune`

- [ ] `scripts/eval_classify.py`: chạy 600 mẫu eval qua Qwen3-4B gốc, `khoanda-classify` và Gemini. Đo tỉ lệ đúng nhóm (tổng, và riêng trên đơn vị lạ), tỉ lệ JSON hợp lệ, p50/p95 theo kích thước lô.
- [ ] `docs_ai/FINETUNE_REPORT.md`: cách sinh data, thông số train (ghi rõ `max_seq_length`), bảng kết quả, giới hạn.
- [ ] Đặt `OLLAMA_KEEP_ALIVE=-1` trên laptop để không mất khoảng 12s nạp model ở lần gọi đầu.
- [ ] Commit data, script và `Modelfile`. Lưu `adapter_model.safetensors` và file GGUF lên Hugging Face Hub (repo private) hoặc Google Drive.

**Xong khi:** có bảng so sánh 3 model trên 600 mẫu.

### Thứ Sáu 27/11: ghép AI ↔ backend, dự phòng nhiều tầng (AI + BE)

Nhánh: `feat/ai-fallback` (AI), `feat/integration` (BE)

AI service:
- [ ] `LLMClient` nhận **danh sách model dự phòng cho từng endpoint**. Ví dụ: `classify` đi Gemini → Gemini key thứ hai → `khoanda-classify`; các endpoint khác đi Gemini → Gemini key thứ hai.
- [ ] Gemini sai định dạng thì chuyển sang model tiếp theo, không trả 502 ngay.
- [ ] Chia thời gian: model chính tối đa khoảng 2s, để model dự phòng còn đủ thời gian.
- [ ] `classify`: đổi id thành "1", "2", … trước khi gửi cho model rồi đổi lại khi nhận; giới hạn 10 giao dịch mỗi lô khi chạy bằng model trên máy.
- [ ] Cache theo hash đầu vào cho các kịch bản demo (kế hoạch cũ có nhưng chưa làm).
- [ ] Sửa 2 lỗi nhỏ đã thấy khi gọi thật:
  - `chat` còn viết lẫn tên nhóm tiếng Anh ("mua sắm (shopping)"): dịch tên nhóm trong `context` trước khi gửi;
  - `explain-risk` chép gần nguyên ví dụ mẫu: viết lại các ví dụ mẫu trong prompt cho đa dạng hơn.

Backend và ghép nối:
- [ ] Chạy `docker compose up` trên máy: postgres, ai-service, backend, caddy.
- [ ] Chạy trọn các luồng A–D với `aiUsed: true`.
- [ ] Thử ngắt Gemini (đặt sai key): app vẫn chạy bằng dự phòng, `aiUsed: false`.

**Xong khi:** các luồng A–D chạy được trên máy, cả khi có AI lẫn khi mất AI.

### Thứ Bảy 28/11: deploy VPS (BE + AI)

- [ ] Thuê VPS 4, cài Ubuntu 22.04 hoặc 24.04, Docker, **swap 2 GB**.
- [ ] Trỏ bản ghi A của tên miền về VPS. Caddy tự cấp HTTPS.
- [ ] Đưa `.env` lên VPS (không commit): key Gemini chính, key Gemini thứ hai, `AI_INTERNAL_KEY`, thông tin Postgres.
- [ ] Tuỳ chọn: mở đường hầm (Cloudflare Tunnel hoặc Tailscale) để AI service trên VPS gọi được Ollama trên laptop.
- [ ] Chạy `scripts/smoke_live.py` trên VPS, kiểm độ trễ thật khi gọi từ VPS.

**Xong khi:** frontend (hoặc Swagger) gọi được `https://api.<domain>` và các luồng A–D chạy trên VPS.

### Chủ Nhật 29/11: kiểm tra link trong ảnh tin nhắn (AI + BE + FE)

Nhánh: `feat/ai-linkCheck`

- [ ] AI: `extract` trả thêm `links[]`. Prompt `payment_page` thêm dấu hiệu đòi OTP, mật khẩu, số thẻ, nhái thương hiệu.
- [ ] BE: gom link (regex + `links[]`), tối đa 3 link. Mở bằng `safe-fetch`, theo redirect tối đa 5 bước và kiểm SSRF ở **từng** bước. Nhận diện file APK qua header, không tải về.
- [ ] BE: luật mới: tên miền cuối sau redirect là tên miền nhái, link rút gọn, host là IP, tên miền `xn--`, APK, form đăng nhập trên tên miền lạ.
- [ ] BE: trả thêm `links: [{url, finalUrl, level, reasons}]`.
- [ ] FE: nút "Kiểm tra link" (chỉ mở link khi người dùng bấm), thẻ kết quả cho từng link, hiện tiến trình.
- [ ] Cập nhật `server/docs_server/API.md`.

**Xong khi:** demo được kịch bản "chụp tin nhắn có link tải app giả mạo, app báo rủi ro cao và giải thích".

### Thứ Hai 30/11 – Thứ Ba 1/12: agent "hỏi lại trước khi chuyển" HOẶC kiểm chất lượng

**Điều kiện:** chỉ làm agent nếu tới sáng 30/11 các luồng A–D đã chạy ổn trên VPS và frontend đã có đủ màn hình chính. Nếu không, dành 2 ngày này cho kiểm chất lượng.

**Phương án A: agent** (nhánh `feat/ai-guardAgent`; thiết kế viết vào `docs_ai/AGENT_GUARD.md` trước khi code)
- [ ] AI: `/v1/guard/step` trả về một trong 3 loại `ask` | `tool` | `final`. Công cụ `search_scams` chạy ngay trong AI service. Kiểm đầu ra bằng `guard.py`. Tối đa 4 câu hỏi.
- [ ] BE: lưu phiên trong bộ nhớ (15 phút), thêm `POST /transfers/:checkId/guard` và `POST /guard/:sessionId/reply`. Công cụ `check_link` và `lookup_account`. Tính sẵn `facts`.
- [ ] Quy tắc bắt buộc: agent **không được hạ mức rủi ro** và không được mở khoá nhanh hơn. Chỉ đề xuất các hành động trong danh sách cố định.
- [ ] FE: khung chat đè lên màn hình chuyển tiền, nút chip trả lời nhanh, thẻ kết luận.

**Phương án B: kiểm chất lượng** (luôn phải làm phần tối thiểu bên dưới, dù chọn phương án nào)
- [ ] `tests/test_contract.py`: mỗi endpoint trả đúng schema trong `API.md`.
- [ ] Đo p95: chạy mỗi kịch bản khoảng 20 lần trên VPS, mục tiêu p95 < 3,5s.
- [ ] Thử `extract` với 10 ảnh thật trong `tests/images/` (lời mời đầu tư, tin nhắn "làm nhiệm vụ", shop giả, lịch sử chuyển khoản).
- [ ] Đo RAG với embedding thật (hiện báo cáo mới đo bằng từ khoá).

### Thứ Tư 2/12: đóng băng code, tập demo

- [ ] **Không merge tính năng mới.** Chỉ sửa lỗi chặn demo.
- [ ] Bật thanh toán cho Gemini API trong ngày demo, **đặt giới hạn chi tiêu**.
- [ ] Chạy trước các kịch bản demo để cache có sẵn câu trả lời.
- [ ] Tập demo 2–3 lần theo kịch bản cố định, bấm giờ.
- [ ] Chuẩn bị phương án khi mất mạng: video quay sẵn các luồng.
- [ ] Slide: vấn đề → giải pháp → demo → kiến trúc (Gemini, dự phòng nhiều tầng, model fine-tune riêng) → số liệu (RAG, fine-tune, độ trễ) → hướng phát triển.

### Thứ Năm 3/12: nộp bài

- [ ] Kiểm lại link demo, tài khoản demo, README chạy được từ đầu.
- [ ] Nộp.

---

## 2. Phụ thuộc giữa các phần

```
Fine-tune xong (26) ──► Dự phòng nhiều tầng (27) ──┐
                                                    ├──► Deploy VPS (28) ──► Link check (29) ──► Agent (30–1) ──► Đóng băng (2)
FE có màn hình chính ───────────────────────────────┘                          ▲
                                                                               └── check_link dùng lại cho agent
```

## 3. Rủi ro và cách xử lý

| Rủi ro | Mức | Cách xử lý |
|---|---|---|
| Frontend chưa có code trong repo | **Cao** | Xác nhận ngay hôm nay ai làm FE, đang ở đâu. Nếu chậm thì bỏ agent, dồn người sang FE |
| Gemini free tier hết lượt gọi lúc demo | Trung bình | Gemini key thứ hai → Ollama → câu trả lời dự phòng của backend. Bật thanh toán vào ngày demo |
| Laptop chạy Ollama tắt hoặc mất mạng | Thấp | Ollama chỉ là tầng dự phòng; app vẫn chạy bằng Gemini và câu trả lời dự phòng của backend |
| VPS hết RAM khi build | Trung bình | Swap 2 GB; hoặc build image trên laptop rồi đẩy lên VPS |
| Mở link lừa đảo báo cho kẻ gian biết nạn nhân đã bấm | Trung bình | Chỉ mở khi người dùng bấm "Kiểm tra link", có giải thích trước |
| Agent bị lợi dụng để lách cảnh báo | Trung bình | Không được hạ mức rủi ro, đồng hồ đếm ngược giữ nguyên, hành động chỉ trong danh sách cố định |
| Hết thời gian | Cao | Bỏ theo thứ tự ở mục 4 |

## 4. Nếu thiếu thời gian thì bỏ theo thứ tự

1. Agent "hỏi lại trước khi chuyển": chuyển thành slide "hướng phát triển" kèm thiết kế.
2. Đường hầm từ VPS về Ollama: chỉ trình bày số liệu fine-tune, demo chạy Gemini.
3. Kiểm tra link: giữ phần luật tên miền và APK, bỏ phần AI đọc trang.
4. Đo p95 đầy đủ: chỉ đo các kịch bản demo.

**Không bao giờ bỏ:** luồng A–D chạy trên VPS, dự phòng khi AI lỗi, video quay sẵn.

## 5. Việc cho lần fine-tune sau (sau 3/12)

- Không sửa tay `classify_train.jsonl`: thêm đơn vị và cách ghi mới vào `build_classify_data.py`, data thật để ở `classify_extra.jsonl`.
- Sửa prompt hoặc schema thì sinh lại toàn bộ data. Giữ nguyên `classify_eval.jsonl` để so được với lần trước.
- Train lại từ model gốc với `max_seq_length = 4096`. Đặt tên phiên bản mới (`khoanda-classify:v2`), chấm điểm rồi mới đổi sang dùng.
- Cân nhắc fine-tune thêm `explain-risk` và `summarize-month`, lọc data qua `guard.py`.
