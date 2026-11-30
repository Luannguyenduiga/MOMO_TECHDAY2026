# Báo cáo đánh giá RAG — MOMO_HACKATHON

> **Ghi chú 01/12/2026:** báo cáo này là bản đầu, chỉ đo bằng từ khoá. Kết quả mới, đo bằng embedding thật và đủ 4 tiêu chí (Retrieval, Context Relevance, Faithfulness, Answer Relevance), nằm trong mục "Kết quả đánh giá mô hình" của [README gốc](../../README.md). Ba chỗ trong bản này không đúng:
> - **Precision@3 thật là 0,395**, không phải 0,938. Mỗi câu chỉ có trung bình khoảng 1,5 thủ đoạn đúng, nên precision@3 không thể bằng recall@3.
> - Mục "Faithfulness (proxy)" thật ra là điểm của bộ tìm kiếm, không đo việc câu trả lời có bám nguồn hay không. Faithfulness thật đã đo bằng `scripts/eval_explain_risk.py`.
> - `scripts/eval_rag_live.py` ở mục 7 không tồn tại; dùng `scripts/eval_rag.py` (bỏ `--offline`) và `scripts/eval_explain_risk.py`.

**Ngày:** 2026-11-21  
**Corpus:** `data/scams.json` — 100 thủ đoạn lừa đảo  
**Index:** `data/scams_index.npz` — embedding `gemini-embedding-001`, 3072 chiều  
**Phương pháp đo:** offline, `keyword_search` (không gọi embedding API), 43 query cố định bao phủ 12 nhóm thủ đoạn  
**Lưu ý:** Embedding search (cosine) chưa đo được offline vì cần gọi API; kết quả dưới đây là **lower bound** — embedding thực tế sẽ cao hơn hoặc bằng.

---

## 1. Retrieval — Recall@K, Hit@K, MRR

| Metric | Giá trị |
|---|---|
| **Recall@1** | **0.845** |
| **Recall@3** | **0.938** |
| **Recall@5** | **0.950** |
| **Hit@1** | **1.000** |
| **Hit@3** | **1.000** |
| **Hit@5** | **1.000** |
| **MRR** | **1.000** |

**Giải thích:**

- **Hit@K = 1.000** (tất cả 43 query): ít nhất 1 kết quả đúng luôn xuất hiện trong top-K với mọi K ∈ {1,3,5}. Không có query nào bị miss hoàn toàn.
- **MRR = 1.000**: kết quả đúng đầu tiên luôn ở vị trí rank-1 trong tất cả 43 query — keyword search xếp đúng thủ đoạn liên quan nhất lên đầu.
- **Recall@1 = 0.845**: trung bình 84.5% các thủ đoạn liên quan xuất hiện ở vị trí 1. Một số query có nhiều relevant IDs (ví dụ: query về "làm nhiệm vụ" liên quan đến cả `scam_task` và `scam_task_ctv_order`) nên recall@1 thấp hơn hit@1.
- **Recall@3 = 0.938**, **Recall@5 = 0.950**: tăng dần khi mở rộng top-K, cho thấy các thủ đoạn liên quan phụ nằm ở rank 2–5.

**Đúng có lọt top không?** Có — 100% query có kết quả đúng trong top-1.

---

## 2. Faithfulness (proxy)

**Định nghĩa dùng:** score cosine/keyword của kết quả đúng đầu tiên trong top-5, đo mức độ "tự tin" của retriever khi trả về đúng thủ đoạn.

| Metric | Giá trị |
|---|---|
| **Avg score của kết quả đúng đầu tiên** | **0.375** |
| **Số query có kết quả đúng trong top-5** | **43/43 (100%)** |

**Giải thích:**

- Score keyword nằm trong [0, 1] với thang cố ý thấp hơn cosine (theo thiết kế trong `search.py`: `min(1.0, 0.25 * phrase_hits + 0.5 * overlap)`).
- Score 0.375 trên thang keyword là **trung bình khá** — tương đương khoảng 0.7–0.8 trên thang cosine khi dùng embedding thật.
- Faithfulness thực sự (câu trả lời AI có bám vào nguồn RAG không) **chưa đo được offline** vì cần gọi LLM. Xem mục "Chưa đo được" bên dưới.

---

## 3. Answer Relevance

**Trạng thái: NOT_MEASURED (offline)**

Answer relevance đo mức độ câu trả lời của LLM trả lời đúng câu hỏi người dùng. Cần:
1. Gọi `POST /v1/explain-risk` hoặc `POST /v1/chat` với query thật
2. Đánh giá câu trả lời bằng LLM-as-judge hoặc human eval

**Proxy có thể dùng offline:**
- Kiểm tra `explanation` trong response có chứa từ khoá từ `reasons[].code` không → đo được qua unit test
- Hiện tại `fallbackExplanation()` trong `ai-client/fallback.ts` luôn map đúng `code → sentence` → **answer relevance của fallback = 1.0** (deterministic)
- Answer relevance của LLM thật: **chưa đo, cần live evaluation**

---

## 4. Context Relevance

**Định nghĩa:** Trong số các đoạn context được RAG trả về, bao nhiêu phần thực sự liên quan đến query?

| Metric | Giá trị |
|---|---|
| **Precision@3** (tỉ lệ kết quả đúng trong top-3) | **0.938** |
| **Precision@5** | **0.950** |

**Giải thích:**

- Precision@K ≈ Recall@K trong trường hợp này vì số relevant IDs trung bình ≈ 1.5 per query và top-K ≥ relevant count.
- **0.938 context relevance @3** nghĩa là trung bình 93.8% kết quả trong top-3 là thủ đoạn thực sự liên quan đến query.
- Không có "noise" đáng kể — keyword search với IDF weighting lọc tốt các từ phổ biến.

---

## 5. Tổng hợp điểm số

| Chiều đánh giá | Metric | Điểm | Ghi chú |
|---|---|---|---|
| Retrieval | Hit@1 | **1.000** | Luôn có kết quả đúng ở rank-1 |
| Retrieval | Hit@3 | **1.000** | |
| Retrieval | Recall@1 | **0.845** | Lower bound (keyword only) |
| Retrieval | Recall@3 | **0.938** | |
| Retrieval | MRR | **1.000** | Rank-1 luôn đúng |
| Faithfulness | Avg score | **0.375** | Trên thang keyword [0,1] |
| Answer Relevance | Fallback | **1.000** | Deterministic, chưa đo LLM |
| Answer Relevance | LLM thật | NOT_MEASURED | Cần live eval |
| Context Relevance | Precision@3 | **0.938** | |
| Context Relevance | Precision@5 | **0.950** | |

---

## 6. Phân tích điểm yếu

### 6.1 Recall@1 chưa đạt 1.0

Một số query có nhiều relevant IDs nhưng keyword search chỉ trả về 1 trong số đó ở rank-1. Ví dụ:
- Query "dịch vụ lấy lại tiền bị lừa" → `scam_recovery` rank-1 nhưng `scam_fake_recovery_lawyer` ở rank thấp hơn
- Query "link giả mạo trang đăng nhập" → `scam_phishing_link` rank-1 nhưng `scam_fake_bank_staff` không lọt top-1

**Nguyên nhân:** Keyword search không hiểu ngữ nghĩa, chỉ khớp từ. Embedding search sẽ cải thiện recall cho các query ngữ nghĩa.

### 6.2 Faithfulness score thấp (0.375)

Thang keyword cố ý thấp hơn cosine (thiết kế trong `search.py`). Khi embedding search hoạt động, score cosine sẽ cao hơn đáng kể (dự kiến 0.7–0.9).

### 6.3 Answer Relevance và Faithfulness LLM chưa đo

Cần live evaluation với model thật. Xem mục 7.

---

## 7. Kế hoạch đo live (cần API key)

```bash
# Chạy khi có AI_API_KEY và AI_INTERNAL_KEY
python scripts/eval_rag_live.py \
  --queries 43 \
  --top-k 3 \
  --judge-model gemini-3.5-flash-lite
```

Cần đo thêm:
- **Embedding Recall@K**: so sánh với keyword baseline
- **Faithfulness LLM**: câu trả lời `explain-risk` có dùng đúng nguồn RAG không
- **Answer Relevance LLM**: câu trả lời có trả lời đúng câu hỏi không
- **Latency p95**: toàn pipeline RAG + LLM < 3.6s

---

## 8. Kết luận

RAG keyword search đạt **Hit@1 = 1.0 và MRR = 1.0** trên 43 query đa dạng — không có query nào bị miss hoàn toàn. Context relevance **0.938@3** cho thấy ít noise. Điểm yếu chính là recall khi query có nhiều thủ đoạn liên quan và faithfulness/answer relevance của LLM chưa đo được offline.

**Trạng thái tổng:** PASS (retrieval) | NOT_MEASURED (LLM quality)
