# Note.md — Bugs cần fix

## BUG-01 · HIGH · `transactions.controller.ts`

**Vị trí:** `src/transactions/transactions.controller.ts` — method `updateCategory`

**Mô tả:** Dùng `@Query('id')` thay vì `@Param('id')` để lấy transaction id.

```ts
// SAI
updateCategory(
  @CurrentUser() user: AuthUser,
  @Query('id') id: string,       // ← id luôn undefined
  @Query() dto: UpdateTransactionDto,
)

// ĐÚNG
updateCategory(
  @CurrentUser() user: AuthUser,
  @Param('id') id: string,       // ← lấy từ route :id
  @Query() dto: UpdateTransactionDto,
)
```

**Tác động:** Mọi request `PATCH /api/transactions/:id/category` đều nhận `id = undefined` → service luôn throw `NOT_FOUND` dù id hợp lệ.

**Test liên quan:** `test/transactions/transactions.e2e-spec.ts` — "category hợp lệ → cập nhật thành công"

---

## BUG-02 · HIGH · `reports.service.ts`

**Vị trí:** `src/reports/reports.service.ts` — method `create`

**Mô tả:** `throw new AppError('ALREADY_REPORTED', ...)` nhưng `ALREADY_REPORTED` không có trong `ErrorCode` ở `src/common/app-error.ts`.

```ts
// app-error.ts — thiếu entry này
export const ErrorCode = {
  // ...
  // ALREADY_REPORTED: 409  ← THIẾU
};
```

**Tác động:** `ErrorCode['ALREADY_REPORTED']` = `undefined` → `HttpException` nhận status `undefined` → crash 500 thay vì 409 khi user báo cáo cùng tài khoản lần 2.

**Fix:** Thêm `ALREADY_REPORTED: 409` vào `ErrorCode` trong `src/common/app-error.ts`.

**Test liên quan:** `test/reports/reports.e2e-spec.ts` — "báo cáo cùng tài khoản lần 2 → 409"

---

## BUG-03 · HIGH · `vault.service.ts`

**Vị trí:** `src/vault/vault.service.ts` — method `release`

**Mô tả:** `throw new AppError('ALREADY_RELEASED', ...)` nhưng `ALREADY_RELEASED` không có trong `ErrorCode`.

**Tác động:** Khi release vault item đã được lấy ra, server crash 500 thay vì trả lỗi có kiểm soát.

**Fix:** Thêm `ALREADY_RELEASED: 409` vào `ErrorCode` trong `src/common/app-error.ts`.

---

## BUG-04 · MEDIUM · `quick-check.service.ts`

**Vị trí:** `src/quick-check/quick-check.service.ts` — method `check`

**Mô tả:** `throw new AppError('UNSUPPORTED_MEDIA', ...)` nhưng `UNSUPPORTED_MEDIA` không có trong `ErrorCode`.

**Tác động:** Upload ảnh sai định dạng (không phải PNG/JPEG/WebP) → crash 500 thay vì 4xx.

**Fix:** Thêm `UNSUPPORTED_MEDIA: 415` vào `ErrorCode` trong `src/common/app-error.ts`.

---

## BUG-05 · LOW · `reports.controller.ts`

**Vị trí:** `src/reports/reports.controller.ts` — method `guide`

**Mô tả:** `GET /api/help/scam-guide` thiếu decorator `@Public()` nên bị `JwtAuthGuard` chặn, yêu cầu token dù đây là endpoint public guide.

```ts
// THÊM @Public() vào method guide
@Public()
@Get('help/scam-guide')
guide(@Query() q: ScamGuideQueryDto) {
  return this.reports.guide(q.type);
}
```

**Tác động:** Frontend không thể hiển thị hướng dẫn chống lừa đảo cho user chưa đăng nhập.

**Test liên quan:** `test/reports/reports.e2e-spec.ts` — "thiếu token → 401 (BUG-05)"

---

## Tổng hợp fix cho `src/common/app-error.ts`

Thêm 3 entry vào `ErrorCode`:

```ts
export const ErrorCode = {
  // ... các entry hiện có ...
  ALREADY_REPORTED: 409,
  ALREADY_RELEASED: 409,
  UNSUPPORTED_MEDIA: 415,
} as const;
```

---

## Ghi chú thêm

### `notifications.service.ts` — `createdAt` map từ `sendAt`

**Vị trí:** `src/notifications/notifications.service.ts` — `toNotificationDto`

```ts
createdAt: toVNIso(n.sendAt),  // ← dùng sendAt, không phải createdAt
```

Field `createdAt` trong `NotificationDto` thực ra là thời điểm gửi (`sendAt`), không phải thời điểm tạo bản ghi. Cần confirm với team đây là design choice hay bug.

---

## Trạng thái test

| Module        | File                                             | Trạng thái                      |
| ------------- | ------------------------------------------------ | --------------------------------- |
| auth          | `test/auth/auth.e2e-spec.ts`                   | ✅ 14/14 PASS                     |
| auth PIN      | `test/auth/pin.e2e-spec.ts`                    | Chưa chạy                       |
| transactions  | `test/transactions/transactions.e2e-spec.ts`   | ✅ 15/15 PASS (BUG-01 che khuất) |
| wallet        | `test/wallet/wallet.e2e-spec.ts`               | Chưa chạy                       |
| transfers     | `test/transfers/transfers.e2e-spec.ts`         | Chưa chạy                       |
| vault         | `test/vault/vault.e2e-spec.ts`                 | Chưa chạy                       |
| insights      | `test/insights/insights.e2e-spec.ts`           | Chưa chạy                       |
| assistant     | `test/assistant/assistant.e2e-spec.ts`         | Chưa chạy                       |
| reports       | `test/reports/reports.e2e-spec.ts`             | Chưa chạy (BUG-02 sẽ fail)     |
| notifications | `test/notifications/notifications.e2e-spec.ts` | Chưa chạy                       |
| risk (unit)   | `test/risk/risk.rules.spec.ts`                 | Chưa chạy                       |
