# Deploy: Render (backend + AI + DB) và Netlify (frontend)

```
Netlify (client/)  ──HTTPS──▶  Render khoanda-api (server/)  ──HTTPS + X-Internal-Key──▶  Render khoanda-ai (ai-service/)
                                        │
                                        └──▶ Render Postgres khoanda-db
```

Luồng CI/CD:
- Mở PR hoặc push lên `main` → GitHub Actions chạy [.github/workflows/ci.yml](../.github/workflows/ci.yml) (build + test server, pytest ai-service, lint + build client).
- Merge vào `main` → Render chỉ deploy service có thay đổi (`buildFilter`), và chỉ khi CI pass (`autoDeployTrigger: checksPass`).
- Netlify tự build lại khi `client/` thay đổi.

## 1. Render (làm 1 lần)

1. Đăng nhập https://dashboard.render.com bằng GitHub → **New → Blueprint** → chọn repo này, nhánh `main`.
2. Render đọc [render.yaml](../render.yaml) và tạo `khoanda-db`, `khoanda-ai`, `khoanda-api`. Nó sẽ hỏi các biến `sync: false`:

   | Service | Biến | Giá trị |
   |---|---|---|
   | khoanda-ai | `AI_API_KEY`, `AI_MODEL_TEXT`, `AI_MODEL_VISION`, `AI_EMBEDDING_*`, `FALLBACK_AI_*` | copy từ `.env` local (để trống nếu không dùng) |
   | khoanda-api | `AI_SERVICE_URL` | `https://khoanda-ai.onrender.com` (URL thật của service AI, xem ở trang service) |
   | khoanda-api | `CORS_ORIGIN`, `WEBAUTHN_ORIGIN` | `https://<site>.netlify.app` (chưa có thì điền tạm, sửa sau bước 2) |
   | khoanda-api | `APP_DOMAIN`, `WEBAUTHN_RP_ID` | `<site>.netlify.app` (không có `https://`) |
   | khoanda-api | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | copy từ `.env` local |

   `AI_INTERNAL_KEY` và `JWT_SECRET` do Render tự sinh.
3. **Seed dữ liệu demo lần đầu:** vào `khoanda-api` → Environment → đặt `RUN_SEED=1` → Save (Render deploy lại) → kiểm tra đăng nhập được `minh@khoanda.vn / demo1234` → đổi `RUN_SEED=0`.
   Seed xoá rồi tạo lại dữ liệu demo, nên đừng để `1` (gói free khởi động lại container mỗi lần service thức dậy).
4. Kiểm tra: `https://khoanda-ai.onrender.com/health` và `https://khoanda-api.onrender.com/docs`.

## 2. Netlify (làm 1 lần)

1. https://app.netlify.com → **Add new site → Import an existing project → GitHub** → chọn repo.
   Netlify đọc [netlify.toml](../netlify.toml) (base `client`, publish `dist`), không cần chỉnh.
2. **Site configuration → Environment variables**: thêm `VITE_API_URL = https://khoanda-api.onrender.com/api`.
3. Deploy, rồi đổi tên site (Site configuration → Change site name) nếu muốn.
4. Quay lại Render cập nhật `CORS_ORIGIN`, `APP_DOMAIN`, `WEBAUTHN_*` theo domain Netlify cuối cùng.

## 3. Bật bắt buộc CI trước khi merge (tuỳ chọn)

GitHub repo → Settings → Branches → Add rule cho `main` → bật **Require status checks to pass** → chọn 3 job `Backend (NestJS)`, `AI service (FastAPI)`, `Frontend (Vite)`.

## 4. Nạp tiền vào ví: giả lập hoặc tiền thật (SePay)

Mặc định `TOPUP_MODE=simulated`: app hiện mã QR demo, người dùng chọn ngân hàng rồi bấm "Tôi đã chuyển khoản" là ví được cộng. Không có tiền thật.

Muốn nhận **tiền thật** (người dùng quét VietQR bằng app ngân hàng, tiền về là ví tự cộng):

1. Đăng ký https://my.sepay.vn → liên kết tài khoản ngân hàng nhận tiền của nhóm.
2. SePay → **Webhooks → Thêm webhook**:
   - URL: `https://khoanda-api.onrender.com/api/wallet/topup-webhook/sepay`
   - Sự kiện: tiền vào. Xác thực: **API Key** → tự đặt một chuỗi dài ngẫu nhiên.
3. Render → `khoanda-api` → Environment:

   | Biến | Giá trị |
   |---|---|
   | `TOPUP_MODE` | `sepay` |
   | `TOPUP_BANK_BIN` | BIN 6 số của ngân hàng nhận (MB `970422`, VCB `970436`, TCB `970407`, ACB `970416`, BIDV `970418`, VietinBank `970415`) |
   | `TOPUP_BANK_ACCOUNT` | số tài khoản đã liên kết SePay |
   | `TOPUP_BANK_NAME` | tên hiển thị, vd. `MB Bank` |
   | `TOPUP_ACCOUNT_NAME` | tên chủ tài khoản (IN HOA, không dấu) |
   | `SEPAY_WEBHOOK_KEY` | đúng chuỗi API Key ở bước 2 |

4. Thử: nạp 10.000đ, quét QR bằng app ngân hàng (nội dung phải giữ nguyên mã `KD…`), chờ vài giây là app báo thành công.

**Chỉ muốn QR quét được để demo, không cần SePay:** đặt `TOPUP_BANK_BIN`, `TOPUP_BANK_ACCOUNT`, `TOPUP_BANK_NAME`, `TOPUP_ACCOUNT_NAME` và giữ `TOPUP_MODE=simulated`. QR là VietQR thật (quét ra đúng tên chủ tài khoản), nhưng ví vẫn cộng theo nút "Tôi đã chuyển khoản", và app luôn hiện dòng "Bản demo: không cần chuyển tiền thật". Nếu ai đó vẫn chuyển thật thì tiền vào tài khoản đã cấu hình, còn ví trong app không tự cộng.

## Lưu ý gói free

- Service ngủ sau 15 phút không có request; lần gọi đầu mất ~30–60s. **Mở app vài phút trước khi demo.**
- Postgres free hết hạn sau 30 ngày.
- CI chưa chạy test e2e (`pnpm test:e2e`) vì hiện còn nhiều test fail trên máy local.
