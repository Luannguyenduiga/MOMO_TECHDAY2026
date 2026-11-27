# Backend – NestJS

Backend chính của Khoan Đã: ví giả lập, giao dịch, chấm rủi ro bằng luật, két an toàn, Face ID (WebAuthn), thông báo. Gọi **AI service** (FastAPI) để giải thích, đọc ảnh, tìm thủ đoạn và trả lời câu hỏi.

Đặc tả API: [../docs/API.md](../docs/API.md) · Swagger khi chạy: `http://localhost:3001/docs`

## Công nghệ

| Mục                             | Công nghệ                                            |
| -------------------------------- | ------------------------------------------------------ |
| Framework                        | NestJS (TypeScript)                                    |
| ORM                              | Prisma                                                 |
| Cơ sở dữ liệu                | PostgreSQL                                             |
| Xác thực                       | JWT · `@simplewebauthn/server` (Face ID / vân tay) |
| Tài liệu API                   | `@nestjs/swagger`                                    |
| Hẹn giờ thông báo nhắc lại | `@nestjs/schedule`                                   |
| Web Push (nên có)              | `web-push`                                           |

## Chạy ở máy cá nhân

```bash
cd server
pnpm install
cp ../.env.example .env        # điền giá trị
npx prisma migrate dev         # tạo bảng
pnpm run seed                   # nạp tài khoản mẫu, 3 tháng giao dịch, kịch bản lừa
pnpm run start:dev              # http://localhost:3001
```

Cần PostgreSQL đang chạy. Nhanh nhất: `docker compose up -d postgres` ở thư mục gốc.
Cần AI service đang chạy ở `AI_SERVICE_URL`. Nếu không chạy, backend vẫn hoạt động và dùng lời giải thích dự phòng.

## Chạy test

```bash
pnpm test                        # unit test, không cần DB
pnpm run test:e2e                # e2e, chạy trên DB riêng (không đụng DB dev)
```

Test e2e tạo rất nhiều tài khoản dùng thử, giao dịch và báo cáo, nên **chạy trên DB riêng**:

1. Tạo DB `khoanda_test` một lần (lệnh SQL trong `.env.test.example`).
2. `cp .env.test.example .env.test` rồi điền mật khẩu.
3. Mỗi lần chạy, Jest tự `prisma migrate deploy` + seed lên DB test (`test/global-setup.ts`), rồi nạp `.env.test` đè lên `.env` cho mọi file test (`test/setup-env.ts`).

Thiếu `.env.test`, hoặc tên DB trong đó không chứa `test`, thì test dừng ngay để không ghi nhầm vào DB dev. Máy yếu RAM thì chạy `pnpm run test:e2e -w 2`.

## Cấu trúc thư mục

```
server/
├── prisma/
│   ├── schema.prisma
│   └── seed.ts
└── src/
    ├── main.ts
    ├── auth/            # đăng nhập, phiên dùng thử, PIN
    ├── webauthn/        # Face ID: đăng ký, xác thực, cấp webauthnToken
    ├── wallet/          # số dư
    ├── transactions/    # lịch sử, sửa nhóm chi tiêu
    ├── transfers/       # kiểm trước khi chuyển, thực hiện lựa chọn
    ├── risk/            # luật cố định, thống kê thói quen, điểm rủi ro
    ├── vault/           # két an toàn
    ├── insights/        # tổng kết tháng (tính số liệu)
    ├── assistant/       # chuẩn bị context, gọi AI chat
    ├── quick-check/     # nhận ảnh / link, gọi AI extract
    ├── notifications/   # thông báo trong web, nhắc lại sau chuyển, Web Push
    ├── reports/         # báo cáo, hướng dẫn khi bị lừa
    └── ai-client/       # gọi AI service, timeout 4 giây, dự phòng
```

## Chấm rủi ro (module `risk`)

Điểm rủi ro **luôn do backend tính**, không phụ thuộc AI:

| Mã                      | Luật                                                                           | Điểm cộng (gợi ý) |
| ------------------------ | ------------------------------------------------------------------------------- | ---------------------- |
| `NEW_RECIPIENT`        | Lần đầu chuyển cho người nhận này                                       | +15                    |
| `AMOUNT_UNUSUAL`       | Số tiền > 3 lần trung vị các khoản chuyển cho người lạ trong 90 ngày | +25                    |
| `ESCALATING_TRANSFERS` | ≥ 3 lần trong 24 giờ cho cùng người nhận, số tiền tăng dần           | +30                    |
| `REPORTED_RECIPIENT`   | Tài khoản đã bị người dùng khác báo cáo                              | +30 (từ 3 người: +45)  |
| `SUSPICIOUS_NOTE`      | Nội dung có từ khoá như "nhiem vu", "hoa hong", "dau tu", "coc"            | +10                    |
| `ODD_HOUR`             | Chuyển từ 0h–5h, khác thói quen                                            | +10                    |
| `OVER_BUDGET`          | Vượt xa ngân sách tháng                                                    | +5                     |

Mức: `low` < 40 ≤ `medium` < 70 ≤ `high`. Ngưỡng và điểm sẽ chỉnh khi thử trên dữ liệu mẫu.
`unlockAfterSeconds`: `high` = 5, còn lại = 0.

## Gọi AI service (module `ai-client`)

- Header `X-Internal-Key`, timeout **4 giây**.
- Lỗi hoặc quá hạn: trả lời giải thích soạn sẵn theo mã luật, đặt `aiUsed: false`.
- Cache kết quả cho các kịch bản demo và tổng kết tháng.
