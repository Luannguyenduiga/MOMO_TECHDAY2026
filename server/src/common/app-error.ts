import { HttpException } from '@nestjs/common';

/** Mã lỗi theo client/README.md ("Mã lỗi cần xử lý"). */
export const ErrorCode = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  INSUFFICIENT_BALANCE: 402,
  WEBAUTHN_REQUIRED: 403,
  WEBAUTHN_INVALID: 403,
  NOT_FOUND: 404,
  CHECK_ALREADY_USED: 409,
  EMAIL_TAKEN: 409,
  ALREADY_RELEASED: 409,
  ALREADY_REPORTED: 409,
  CHECK_EXPIRED: 410,
  IMAGE_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  VAULT_LOCKED: 423,
  TOO_MANY_REQUESTS: 429,
} as const;

export type ErrorCodeName = keyof typeof ErrorCode;

/**
 * Lỗi nghiệp vụ. Filter chung trả về `{ error: { code, message } }`.
 * Ví dụ: throw new AppError('INSUFFICIENT_BALANCE', 'Số dư không đủ');
 */
export class AppError extends HttpException {
  constructor(
    public readonly code: ErrorCodeName,
    message: string,
  ) {
    super({ code, message }, ErrorCode[code]);
  }
}
