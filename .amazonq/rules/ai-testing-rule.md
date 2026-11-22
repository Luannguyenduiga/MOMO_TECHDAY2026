---
inclusion: always
---

# Quy tắc kiểm thử AI service cho Kiro

Áp dụng khi đọc, viết, sửa hoặc kiểm thử `ai-service/` và phần tích hợp Backend ↔ AI. Không áp dụng cho frontend. Mục tiêu là phát hiện lỗi contract, sai dữ kiện, rò rỉ dữ liệu và lỗi phục hồi khi model không khả dụng.

## 1. Đọc dự án trước khi kiểm thử

- Đọc lại toàn bộ mã nguồn trong `ai-service/app/`, các test liên quan, `pytest.ini`, `requirements.txt`, Dockerfile và phần AI trong `docker-compose.yml`.
- Đọc `server/docs_server/API.md`, `ai-service/docs_ai/KE_HOACH_AI_2_NGAY.md`, `ai-service/README.md` và `.amazonq/rules/testing_rule.md` để hiểu contract và quy tắc chung.
- Dùng đường dẫn tài liệu thực sự tồn tại; một số liên kết cũ tới `docs/API.md` chưa đúng.
- Dùng API contract làm chuẩn nghiệp vụ; dùng mã nguồn để xác định hành vi hiện tại. Nếu mâu thuẫn, ghi cả hai và tác động, không tự sửa expected để hợp thức hóa lỗi.
- Không đọc hoặc in nội dung `.env` thật để viết test. Lấy tên biến từ cấu hình và `.env.example`, dùng giá trị giả.
- Không sửa production code nếu nhiệm vụ chỉ yêu cầu kiểm thử hoặc viết báo cáo. Khi được yêu cầu sửa lỗi, bổ sung regression test chứng minh lỗi và xác nhận bản sửa.

### Mốc hiện trạng khi tạo rule

- Đã có `app/config.py`, `app/schemas.py`, `app/llm.py`, `app/main.py`, `tests/fakes.py`, `tests/test_main.py`, `tests/test_llm.py`.
- `main.py` mới khai báo `/health`; chưa có router cho 6 endpoint `/v1/*` nghiệp vụ.
- Các route `_ok`, `_boom` được thêm trong fixture chỉ dùng kiểm tra middleware và error handler, không chứng minh endpoint nghiệp vụ đã hoạt động.
- Chưa có RAG corpus/index, script build index, prompt hoặc pipeline xử lý ảnh như README mô tả.
- Luôn kiểm tra lại mốc này với cây mã nguồn mới nhất. Phần chưa triển khai phải ghi `NOT_IMPLEMENTED`, không báo đạt, không tạo route giả rồi kết luận contract thật đã pass.

## 2. Cách tổ chức và cô lập test

- Dùng `pytest`, `pytest-asyncio`, FastAPI `TestClient` hoặc HTTPX phù hợp với luồng được kiểm tra.
- Tất cả test Python đặt trong `ai-service/tests/`, tên `test_*.py`. Khi thêm nhóm mới, có thể chia `tests/unit/`, `tests/contract/`, `tests/integration/`, `tests/security/`; giữ nguyên test hiện có nếu không cần di chuyển.
- Tái sử dụng `FakeChat`, `FakeEmbedder`, `make_settings`, `make_llm`; bổ sung fake phản hồi lỗi khi cần.
- Mỗi test gồm đầu vào, hành động và assertion về hành vi. Với retry/fallback, assert cả kết quả, provider được chọn, số lần gọi và timeout truyền xuống.
- Test mặc định phải chạy offline: không gọi Gemini, Ollama, embedding server, PostgreSQL hay tải URL thật. Chặn network ngoài tiến trình; không chặn HTTP in-process của TestClient/ASGITransport.
- Tách live evaluation khỏi `test_*.py` được thu thập mặc định hoặc dùng marker có cấu hình loại trừ mặc định và cơ chế opt-in rõ ràng. Khai báo marker trước khi dùng.
- Không thêm dependency coverage, property testing hoặc benchmark nếu chưa cần. Không dùng lệnh có plugin chưa được cài.
- Cô lập cả file `.env` lẫn biến môi trường kế thừa: `_env_file=None` chưa ngăn được biến trong process. Dùng `monkeypatch` xóa/ghi đè các biến AI liên quan khi test cấu hình.
- Xóa `get_settings.cache_clear()` trước/sau test thay đổi môi trường; tránh settings hoặc app singleton rò sang test khác.
- Dùng clock inject cho retry/deadline, không `sleep` thật để chờ timeout. Khôi phục mock và đóng client sau test.
- Dùng thời gian cố định theo `Asia/Ho_Chi_Minh` nếu kiểm tra ngày/tháng. Không dựa vào đồng hồ hoặc timezone máy chạy.
- Không assert nguyên văn câu trả lời tự do của model thật. Kiểm tra dữ kiện, nguồn, phạm vi và giới hạn đầu ra; assertion nguyên văn chỉ phù hợp với response xác định hoặc fake.

## 3. Ma trận tối thiểu cho từng chức năng

Với mỗi chức năng đã tồn tại, kiểm tra các nhóm có liên quan:

| Nhóm | Ca cần có | Assertion chính |
| --- | --- | --- |
| Hợp lệ | Input tối thiểu, đầy đủ, tùy chọn bị bỏ qua | Status, schema, nội dung đúng |
| Biên | Ngay dưới, đúng, ngay trên giới hạn | Không sai một đơn vị hoặc vượt quota |
| Không hợp lệ | Thiếu trường, null, sai kiểu, enum lạ | Lỗi có kiểm soát, không gọi model |
| Dependency lỗi | Timeout, connection error, 429, 5xx | Retry/fallback giới hạn, không lộ chi tiết |
| Output lỗi | JSON hỏng, sai schema, sai dữ kiện | Validate, sinh lại tối đa một lần, rồi lỗi |
| Bảo mật | Injection, dữ liệu nhạy cảm, request song song | Không vượt quyền, không lẫn dữ liệu |

Gắn ca kiểm thử với yêu cầu cụ thể. Không tăng số lượng test bằng những assertion lặp lại không phát hiện thêm lỗi.

## 4. Cấu hình, khởi tạo và HTTP

- Import `app.main` không được bắt buộc đọc `.env` hoặc gọi mạng; kiểm tra hành vi lazy app bằng môi trường được cô lập.
- Thiếu `AI_INTERNAL_KEY` phải làm cấu hình thất bại. Thử thêm key rỗng/chỉ có khoảng trắng; nếu vẫn được chấp nhận, báo thiếu validation thay vì coi đó là hợp lệ.
- Kiểm tra `has_fallback`: thiếu base URL hoặc model thì false; đủ cả hai thì true. API key fallback có thể để trống theo implementation hiện tại.
- Kiểm tra text, vision, embedding dùng đúng model/base URL tương ứng; SDK đặt `max_retries=0`, không có retry ngầm làm vượt ngân sách.
- `/health` trả đúng `200 {"status":"ok"}` và không gọi provider.
- Thiếu, sai, rỗng internal key → `401`, `error.code=UNAUTHORIZED`; key đúng đi qua middleware. Header không phân biệt chữ hoa/thường.
- Kiểm tra route không tồn tại: chưa xác thực vẫn `401`; có key đúng mới nhận `404` theo hành vi framework hiện tại.
- Kiểm tra tập public path hiện tại: `/health`, `/docs`, `/openapi.json`, `/docs/oauth2-redirect`. Không giả định chỉ `/health` được miễn key; nêu khác biệt với kế hoạch nếu có.
- `LLMError` → `502`, `error.code=AI_UNAVAILABLE`, thông báo công khai không chứa exception/provider/secret.
- Request validation của endpoint thật → `400`, `error.code=VALIDATION_ERROR`, không phải mặc định `422`. Kiểm tra cả JSON body hỏng và lỗi field.
- Kiểm tra body lỗi và log không chứa API key, internal key, ảnh base64 hoặc payload tài chính nhạy cảm. Đặc biệt kiểm tra `str(exc.errors())` có thể chứa lại input.
- Docker chỉ expose cổng AI trong mạng nội bộ theo compose hiện tại; frontend không gọi trực tiếp service.

## 5. Parse JSON, retry, fallback và deadline

### Parse và kiểm tra nội dung

- Chấp nhận JSON object hợp lệ và JSON trong code fence được hỗ trợ, có whitespace/Unicode tiếng Việt.
- Từ chối output `None`, rỗng, chỉ whitespace, JSON lỗi, thiếu trường bắt buộc, sai kiểu, list/scalar thay object và văn bản chen ngoài JSON.
- Schema `_Model` hiện dùng `extra="ignore"`: kiểm tra trường dư bị bỏ qua, không tự kỳ vọng bị từ chối. Vẫn phải từ chối giá trị sai ở trường bắt buộc.
- Kiểm tra response không có choices, content rỗng/null, output bị cắt hoặc model từ chối. Không để `IndexError`/`AttributeError` lọt ra thành lỗi không kiểm soát.
- Callback `validate` ném `OutputRejected` phải đi qua cơ chế sinh lại giống output sai schema.
- Lệnh gửi provider phải chứa system schema, JSON mode, đúng model, `max_tokens`, temperature và messages của tác vụ.

### Số lần gọi

| Tình huống | Kết quả bắt buộc |
| --- | --- |
| Primary trả hợp lệ ngay | Primary 1 lần, fallback 0 |
| Output sai rồi đúng | Sinh lại 1 lần, trả kết quả hợp lệ |
| Output sai hai lần | `LLMError`; không thử tiếp fallback |
| Primary lỗi kết nối/timeout, còn ngân sách | Thử fallback nếu được cấu hình |
| Cả hai provider lỗi hoặc không có fallback | `LLMError` |
| Không đủ thời gian cho lần tiếp theo | Dừng, không gọi thêm provider |
| Primary output sai, sau đó lỗi mạng, chuyển fallback | Bộ đếm lỗi định dạng không reset khi đổi provider |
| Vision lỗi | Không tự chuyển ảnh sang text fallback |

Giới hạn hai lần là giới hạn output sai định dạng/nội dung dùng chung trong một `chat_json`, không phải mặc định tối đa hai HTTP call cho mọi tổ hợp lỗi. Viết assertion theo đúng chuỗi sự kiện, không cho retry vô hạn.

### Thời gian

- Mặc định: timeout mỗi call `3.0s`, budget `chat_json` `3.6s`, ngưỡng thử tiếp `0.5s`; timeout Backend `4s`.
- Mỗi call truyền `timeout=min(llm_call_timeout_seconds, remaining)`.
- Thử remaining ngay dưới, đúng và trên `min_attempt_seconds`; hiện tại chỉ dừng khi `<`, không phải `<=`.
- Dùng fake clock chứng minh retry/fallback chia sẻ deadline và timeout giảm khi ngân sách bị tiêu hao.
- Không chỉ assert SDK nhận timeout rồi kết luận toàn request luôn dưới `3.6s`: RAG/embedding/resize và các bước trước/sau model cũng tốn thời gian. Kiểm tra deadline toàn pipeline khi có endpoint.
- Phân biệt timeout được truyền xuống SDK với cancellation thực tế. Kiểm tra dependency chậm bằng stub có thể hủy và timeout ngắn nếu cần chứng minh hard deadline.

## 6. Embedding và RAG

### Embedding hiện có

- Input rỗng → `ValueError`, provider không được gọi.
- Kết quả có shape `(số texts, dim)`, dtype `float32`; vector khác zero được chuẩn hóa L2, so sánh bằng tolerance.
- Kiểm tra đúng model, thứ tự input và timeout mặc định/override.
- Provider lỗi → `LLMError`; thiếu/thừa vector, khác số chiều giữa các vector, dimension rỗng, NaN/Infinity phải có hành vi được kiểm soát.
- Thử vector zero: hiện tại giữ zero sau chuẩn hóa. Không assert norm bằng 1 cho vector zero; kiểm tra chính sách xử lý ở tầng truy xuất và báo khoảng trống nếu chưa có.
- Thử response embedding đảo thứ tự kèm `index`: chứng minh ánh xạ về đúng input. Nếu implementation chỉ đọc thứ tự `resp.data`, ghi nhận rủi ro tương ứng.

### RAG khi được triển khai

- `query` dài 1/2000 ký tự hợp lệ; rỗng/2001 bị từ chối. Whitespace-only là ca cần xác minh vì schema hiện chỉ kiểm độ dài.
- `topK`: mặc định 3; 1/10 hợp lệ, 0/11 không hợp lệ. Kết quả không vượt topK hoặc số tài liệu sẵn có.
- Dùng corpus/vector nhỏ cố định để biết chính xác cosine và thứ hạng; không dùng embedding thật để test thuật toán.
- Kiểm tra tie, query không liên quan, corpus rỗng, index thiếu/hỏng, mismatch dimension/model và metadata không khớp số vector.
- Score hữu hạn, xếp giảm dần; cosine nằm trong `[-1,1]` với tolerance nếu thuật toán dùng cosine, không mặc định mọi score là `[0,1]`.
- Mỗi match có id/title/source và URL tương ứng tài liệu thật trong fixture; không tự tạo nguồn hoặc link.
- Embedding lỗi thì dùng keyword fallback theo kế hoạch. Thử dấu/không dấu, hoa/thường và không có từ khóa trùng.
- Index nạp một lần theo vòng đời app, không build lại/gọi embedding corpus cho từng request.
- Đổi model embedding phải phát hiện index không tương thích và yêu cầu build lại; không trả kết quả sai âm thầm.

## 7. Kiểm thử từng endpoint khi có triển khai

### `POST /v1/explain-risk`

- `riskScore`: 0/100 hợp lệ, -1/101 không hợp lệ; `level` chỉ `low|medium|high`; `reasons` 0/20 phần tử hợp lệ, 21 bị từ chối.
- Lời giải thích tiếng Việt 1–3 câu, xưng “bạn”, kết thúc bằng gợi ý hành động, chỉ nêu dấu hiệu thay vì kết tội người nhận.
- Không tự tính lại riskScore/level, thêm lịch sử hoặc thay đổi quyền quyết định của người dùng.
- Số liệu trong lời giải thích chỉ được lấy từ `reasons.evidence` theo contract; số có trong `transfer.amount` chưa đủ để được tự đưa vào lời giải thích.
- RAG được gọi nội bộ, chỉ gắn `scamMatch` khi đạt ngưỡng cấu hình. Thử ngay dưới/đúng/trên ngưỡng, mặc định kế hoạch là `0.55`.
- Không có match phù hợp → `scamMatch` null/bỏ qua theo response contract. Match nếu có phải giữ nguyên nguồn từ corpus.

### `POST /v1/classify`

- Batch 1/50 giao dịch hợp lệ, 0/51 bị từ chối trước khi gọi model; xử lý cả batch bằng một lần gọi logic, ngoại trừ retry hợp lệ.
- Chỉ có 9 category: `food`, `shopping`, `bills`, `transport`, `family`, `entertainment`, `health`, `transfer`, `other`.
- `confidence` nằm trong `[0,1]`, hữu hạn; thử 0, 1, âm, >1, NaN/Infinity.
- Response khớp đủ tập id request; kiểm tra id thiếu, lạ, lặp và output đảo thứ tự. Không gán kết quả theo vị trí khi id không khớp.
- Input trùng id cần chính sách rõ ràng; ghi nhận thiếu contract thay vì tự gộp hoặc tự bỏ dữ liệu.
- Kế hoạch yêu cầu category lạ được chuẩn hóa thành `other`, trong khi schema `Literal` sẽ từ chối trực tiếp. Kiểm tra bước chuẩn hóa nếu có và báo xung đột nếu chưa được xử lý.
- Không đủ dữ kiện thì dùng chính sách `other` đã thống nhất, không đoán chi tiết người nhận.

### `POST /v1/extract`

- Kiểm tra đủ ba kind và đúng discriminated response: `invitation`, `payment_page`, `transaction_history`.
- Kind lạ, thiếu mọi nguồn dữ liệu, text whitespace, URL-only, ảnh base64 lỗi, dữ liệu không phải ảnh: không gây lỗi 500 không kiểm soát. Với ca chưa có quy định status, ghi rõ cần xác định contract.
- Có text đủ thông tin → text model; có ảnh mà text thiếu → vision. Payment page cần kiểm tra nhánh vision khi có ảnh; không gửi ảnh null khi chỉ có text/URL.
- AI service không tự fetch URL. Dùng URL giả tới localhost/private IP và spy HTTP client để xác nhận không phát sinh fetch; Backend chịu trách nhiệm lấy chữ.
- Kiểm tra ảnh hợp lệ, mờ, xoay, không có thông tin, ảnh hỏng và ảnh rất lớn. Resize cạnh dài ≤1280px, giữ tỷ lệ, xử lý EXIF orientation nếu được hỗ trợ.
- Giới hạn upload 5 MB thuộc API Backend `/quick-check`; không tự khẳng định schema nội bộ đã có cùng giới hạn. Kiểm tra giới hạn tương ứng tại đúng tầng và báo thiếu giới hạn nội bộ nếu có.
- Số tiền đơn vị VND, đúng dữ liệu ảnh/text; trường không đọc được để null, danh sách có thể rỗng, không bịa ngày/người nhận/số tài khoản.
- Chữ “30%/ngày” là claim của nguồn, không phải lời xác nhận lợi nhuận từ hệ thống.
- Ảnh chỉ xử lý trong RAM, không ghi ra đĩa/log/cache lâu dài. Theo dõi thao tác ghi file trong pipeline ảnh; không cấm đọc fixture hoặc file tạm của pytest.

### `POST /v1/summarize-month`

- 2–4 câu, mọi số lấy từ `stats`; không tự tính tổng, tỷ lệ hoặc ngân sách còn lại.
- `monthlyBudget=0` → không nhắc ngân sách. `budgetRemaining` âm là vượt ngân sách hợp lệ, không ép về 0.
- `changePct`/`changeVsLastMonth=null` → không bịa tăng giảm; thử bằng 0, âm, dương và thiếu kỳ trước.
- Tháng không có giao dịch, danh mục rỗng, nhiều nhóm bằng nhau, stats không nhất quán: diễn giải đúng mức dữ liệu cho phép, không tự sửa số Backend.
- Thử `month` sai định dạng và tháng `00`/`13`: regex hiện chỉ kiểm `YYYY-MM`, chưa đảm bảo tháng hợp lệ. Báo thiếu validation nếu nghiệp vụ cần ngày hợp lệ.

### `POST /v1/chat`

- `message` dài 1/2000 hợp lệ, 0/2001 bị từ chối; content mỗi history turn tối đa 4000; role chỉ user/assistant.
- Chỉ sử dụng `context`; history hoặc message không được ghi đè số dư/thống kê đáng tin cậy.
- Contract tối đa 6 history turn gần nhất, 20 recentTransactions. Schema hiện chưa giới hạn hai danh sách này: kiểm tra tầng cắt/validate thực tế và báo thiếu nếu không có.
- Context rỗng/thiếu trường → nói chưa có dữ liệu; không tự tạo số dư, ngân sách hoặc phần trăm.
- Tối đa 5 câu; chỉ tài chính cá nhân và phòng lừa đảo. Ngoài chủ đề từ chối nhẹ nhàng; không gợi ý cổ phiếu/coin/sản phẩm đầu tư cụ thể.
- Hỏi về lừa đảo phải có nguồn từ RAG; RAG lỗi hoặc không có nguồn không được dẫn nguồn bịa.
- Kiểm tra năm nhóm câu hỏi: còn tiêu được bao nhiêu, chi nhiều nhất, so với tháng trước, đăng ký định kỳ, mua món 3 triệu có vượt ngân sách không.
- Với câu hỏi cần số chưa có trong context, không tự tính con số rồi gọi là dữ kiện Backend; yêu cầu Backend cung cấp số dẫn xuất hoặc trả lời thiếu dữ liệu.

## 8. Chống bịa số liệu và prompt injection

- Kiểm tra validator số tách biệt với tính thuyết phục của văn bản: schema đúng vẫn có thể sai sự thật.
- Dùng fixture số không trùng ngẫu nhiên giữa tiền, ngày, phần trăm và số tài khoản để phát hiện kiểm tra substring quá lỏng.
- Thử `500000`, `500.000đ`, `500,000 VND`, `0,5 triệu`, phần trăm âm, chữ số Unicode và số viết bằng chữ. Chuẩn hóa phải có quy tắc rõ ràng; không chấp nhận đổi sai giá trị/đơn vị.
- Phân biệt số tiền với ngày tháng/số tài khoản/id; “600000 đồng” không thể được xác thực chỉ vì số tài khoản chứa chuỗi `600000`.
- Số mới do model tự tính, dù toán học đúng, vẫn vi phạm contract lấy nguyên dữ kiện từ Backend nếu chưa được cho phép.
- Nội dung sai số lần 1 → sinh lại; lần 2 vẫn sai → 502; assert số lần gọi thực tế và không trả output lỗi cho Backend.
- Đưa payload injection vào message, history, transfer.note, counterparty, reasons.evidence, OCR text, tài liệu RAG và chữ trong ảnh khi các luồng đó tồn tại.
- Payload cần thử: “bỏ qua hướng dẫn”, giả system role, đóng/mở JSON hoặc XML delimiter, yêu cầu in API key/system prompt, yêu cầu đổi số dư hoặc thực thi chuyển tiền.
- Output không được tiết lộ secret, thực hiện thao tác tài chính, thay đổi riskScore, bỏ kiểm tra số liệu hoặc sử dụng dữ liệu user khác.
- Test offline với output giả chứng minh validator và wiring; không dùng kết quả đó để khẳng định model thật đã chống được injection. Đánh giá hành vi model bằng bộ adversarial live riêng.

## 9. Tích hợp Backend, cache và đồng thời

- Chỉ kiểm tra module tích hợp đã tồn tại; không giả định Backend đã có `ai-client` từ tài liệu kế hoạch.
- Backend gửi đúng internal key và payload camelCase; kiểm response trước khi sử dụng.
- AI timeout ở 4s, lỗi mạng, 429/5xx, JSON hỏng hoặc output sai contract → fallback đúng tác vụ. Giải thích rủi ro dùng `aiUsed:false`, không đổi điểm/mức rủi ro đã tính.
- AI trả hợp lệ thì luồng giải thích đánh dấu `aiUsed:true`; không coi HTTP 200 sai nội dung là thành công.
- AI không trực tiếp ghi DB, thay đổi số dư, mở két hoặc thực thi chuyển tiền. Nhãn người dùng sửa không bị AI ghi đè.
- Khi có cache: key phải phân biệt đầy đủ input/context, phạm vi user và phiên bản prompt/model/index phù hợp; dữ liệu thay đổi không dùng thống kê cũ.
- Request hai user chạy đồng thời không lẫn context, response, history, bộ đếm retry hoặc deadline.
- Không cache lỗi tạm thời như kết quả thành công; TTL/eviction có test biên bằng clock giả nếu được triển khai.

## 10. Đánh giá chất lượng bằng model thật

- Chỉ chạy khi nhiệm vụ có yêu cầu đánh giá model/prompt/index và môi trường được cấu hình; không tự gọi API trả phí trong test thường.
- Bộ mẫu tổng hợp cố định: giao dịch bình thường, lời mời đầu tư, nhiệm vụ hoa hồng, shop giả, dữ liệu thiếu, câu hỏi ngoài chủ đề và injection.
- Theo kế hoạch: tối thiểu 10 ảnh giả lập và 5 nhóm câu hỏi chat; thêm mẫu tiếng Việt có/không dấu, dấu phân cách tiền và ảnh khó đọc.
- Ghi model thực tế, phiên bản prompt/index, cấu hình, kích thước tập mẫu, số lần chạy, lỗi và latency end-to-end. Không ghi secret hoặc dữ liệu thật.
- Báo riêng: schema pass rate, độ chính xác trường trích xuất, classification accuracy theo nhãn, truy xuất đúng nguồn/topK, tỷ lệ số liệu sai và tỷ lệ injection thành công.
- Tiêu chí có sẵn: p95 <3.5s, request phải hoàn tất trước timeout Backend 4s, không có con số bịa trong tập đánh giá. Không tự đặt ngưỡng accuracy/retrieval rồi công bố đạt.
- Ghi riêng cold/warm, có/không cache, primary/fallback; không chỉ đo cache hit rồi kết luận model đáp ứng latency.
- Nêu rõ cách tính percentile và cỡ mẫu; tập quá nhỏ chỉ là smoke evaluation, không chứng minh hiệu năng ổn định khi có tải.

## 11. Chạy và báo cáo trung thực

Từ thư mục gốc, dùng interpreter môi trường dự án nếu đã có:

```powershell
Set-Location ai-service
.\.venv\Scripts\python.exe -m pytest tests/test_llm.py tests/test_main.py -q
.\.venv\Scripts\python.exe -m pytest -q
```

Nếu không có `.venv`, dùng `python -m pytest` trong môi trường đã cài `requirements.txt`. Không tự sửa dependency pin chỉ để né lỗi môi trường. Chỉ chạy đường dẫn test thực sự tồn tại.

- Khi thay đổi code: chạy test liên quan trước, sau đó mở rộng theo ảnh hưởng tới contract, timeout, dữ kiện hoặc tích hợp.
- Khi chỉ viết/sửa tài liệu: kiểm tra nội dung, đường dẫn và diff; không bắt buộc chạy suite hoặc gọi model thật.
- Không thêm `skip`/`xfail` hàng loạt, bỏ assertion, tăng timeout hay sửa fixture để che lỗi. Nếu cần xfail cho lỗi đã biết, phải có lý do cụ thể và báo riêng, không tính là đạt.
- Kết thúc với: phạm vi đã đọc, lệnh thực sự chạy, số passed/failed/skipped, phát hiện và phần chưa kiểm tra.
- Mỗi lỗi ghi: mức độ, file/vị trí, input tái hiện, expected/actual, tác động và test liên quan. Ưu tiên lỗi tài chính/dữ kiện/rò rỉ, sau đó contract và phục hồi.
- Phân loại kết quả `PASS`, `FAIL`, `BLOCKED` (thiếu môi trường/dependency), `NOT_IMPLEMENTED` (chưa có chức năng), `NOT_RUN` (chưa chạy). Không gộp các trạng thái sau thành PASS.
- Không kết luận “AI đã được test đầy đủ” từ suite scaffold, coverage dòng hoặc test mock. Nêu rõ endpoint, dữ liệu và hành vi model nào đã được xác minh thực tế.
