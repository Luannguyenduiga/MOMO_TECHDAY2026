import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from './app-error';

const DEFAULT_CODES: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Dữ liệu không hợp lệ'],
  401: ['UNAUTHORIZED', 'Bạn cần đăng nhập lại'],
  403: ['FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'],
  404: ['NOT_FOUND', 'Không tìm thấy'],
  413: ['IMAGE_TOO_LARGE', 'Ảnh tối đa 5 MB'],
  429: ['TOO_MANY_REQUESTS', 'Bạn thao tác quá nhanh, thử lại sau ít phút'],
};

/** Mọi lỗi đều trả về dạng `{ error: { code, message } }`. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppError) {
      const body = exception.getResponse() as { code: string; message: string };
      return res.status(exception.getStatus()).json({ error: body });
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const [code, fallback] = DEFAULT_CODES[status] ?? [
        `HTTP_${status}`,
        exception.message,
      ];
      const raw = exception.getResponse();
      let message = fallback;
      // ValidationPipe trả message dạng mảng: lấy lỗi đầu tiên
      if (status === 400 && typeof raw === 'object' && raw !== null) {
        const m = (raw as { message?: string | string[] }).message;
        if (Array.isArray(m) && m.length) message = m[0];
        else if (typeof m === 'string') message = m;
      }
      return res.status(status).json({ error: { code, message } });
    }

    this.logger.error(exception);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Có lỗi xảy ra, vui lòng thử lại',
      },
    });
  }
}
