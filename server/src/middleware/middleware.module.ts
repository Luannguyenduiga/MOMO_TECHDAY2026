import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { createRateLimit } from './rate-limit.middleware';
import { RequestLoggerMiddleware } from './request-logger.middleware';

const MINUTE = 60_000;

function envInt(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isInteger(v) && v > 0 ? v : fallback;
}

/** Mặc định bật; tắt khi chạy test (NODE_ENV=test) trừ khi đặt RATE_LIMIT_ENABLED=true. */
function rateLimitEnabled(): boolean {
  const flag = process.env.RATE_LIMIT_ENABLED;
  if (flag !== undefined) return flag === 'true' || flag === '1';
  return process.env.NODE_ENV !== 'test';
}

/**
 * Gắn middleware cho toàn app. Đường dẫn viết không có tiền tố `api` (Nest tự thêm).
 *
 * Giới hạn mặc định cho mỗi IP mỗi phút (đổi bằng biến môi trường):
 * - auth (demo/login/register): RATE_LIMIT_AUTH_MAX = 20. Ban giám khảo có thể chung 1 IP wifi.
 * - gọi AI (quick-check, link-check, assistant, transfers/check, insights): RATE_LIMIT_AI_MAX = 30
 * - mọi route còn lại: RATE_LIMIT_GLOBAL_MAX = 300
 */
@Module({})
export class MiddlewareModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    if (process.env.NODE_ENV !== 'test') {
      consumer
        .apply(RequestLoggerMiddleware)
        .exclude({ path: 'health', method: RequestMethod.GET })
        .forRoutes('*path');
    }

    if (!rateLimitEnabled()) return;

    consumer
      .apply(
        createRateLimit({
          name: 'auth',
          windowMs: MINUTE,
          max: envInt('RATE_LIMIT_AUTH_MAX', 20),
        }),
      )
      .forRoutes(
        { path: 'auth/demo', method: RequestMethod.POST },
        { path: 'auth/login', method: RequestMethod.POST },
        { path: 'auth/register', method: RequestMethod.POST },
      );

    consumer
      .apply(
        createRateLimit({
          name: 'ai',
          windowMs: MINUTE,
          max: envInt('RATE_LIMIT_AI_MAX', 30),
        }),
      )
      .forRoutes(
        { path: 'quick-check', method: RequestMethod.POST },
        { path: 'link-check', method: RequestMethod.POST },
        { path: 'assistant/chat', method: RequestMethod.POST },
        { path: 'transfers/check', method: RequestMethod.POST },
        { path: 'insights/monthly', method: RequestMethod.GET },
      );

    consumer
      .apply(
        createRateLimit({
          name: 'global',
          windowMs: MINUTE,
          max: envInt('RATE_LIMIT_GLOBAL_MAX', 300),
        }),
      )
      .exclude({ path: 'health', method: RequestMethod.GET })
      .forRoutes('*path');
  }
}
