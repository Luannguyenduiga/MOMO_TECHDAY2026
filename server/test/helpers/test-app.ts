import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import supertest from 'supertest';
import { AiClientService } from '../../src/ai-client/ai-client.service';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';
import { PrismaService } from '../../src/prisma/prisma.service';

export const request = ((supertest as any).default ??
  supertest) as typeof supertest;

/**
 * AI service giả: mặc định mọi lời gọi trả null (giống AI lỗi/timeout → dự phòng).
 * Test nào cần AI trả kết quả thì gán hàm tương ứng.
 */
export class FakeAi {
  enabled = true;
  calls: { method: string; args: unknown[] }[] = [];
  explainRisk: (...a: unknown[]) => Promise<unknown> = async () => null;
  extract: (...a: unknown[]) => Promise<unknown> = async () => null;
  classify: (...a: unknown[]) => Promise<unknown> = async () => null;
  summarizeMonth: (...a: unknown[]) => Promise<unknown> = async () => null;
  chat: (...a: unknown[]) => Promise<unknown> = async () => null;

  reset() {
    this.calls = [];
    this.explainRisk = async () => null;
    this.extract = async () => null;
    this.classify = async () => null;
    this.summarizeMonth = async () => null;
    this.chat = async () => null;
  }
}

/** Bọc FakeAi để ghi lại mọi lời gọi. */
function recording(fake: FakeAi) {
  return new Proxy(fake, {
    get(target, prop: string) {
      const v = (target as any)[prop];
      if (typeof v !== 'function' || prop === 'reset') return v;
      return (...args: unknown[]) => {
        target.calls.push({ method: prop, args });
        return v.apply(target, args);
      };
    },
  });
}

export type TestCtx = {
  app: INestApplication;
  prisma: PrismaService;
  ai: FakeAi;
  http: () => ReturnType<typeof request>;
  /** Tạo tài khoản dùng thử mới, trả token và id. */
  demo: () => Promise<{ token: string; userId: string }>;
  auth: (token: string) => { Authorization: string };
};

/** `override`: thay thêm provider khác (vd. LinkInspector giả để không ra internet). */
export async function createTestApp(
  override: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestCtx> {
  const ai = new FakeAi();
  const module = await override(
    Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AiClientService)
      .useValue(recording(ai)),
  ).compile();

  const app = module.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();

  const prisma = app.get(PrismaService);
  const http = () => request(app.getHttpServer());
  return {
    app,
    prisma,
    ai,
    http,
    auth: (token) => ({ Authorization: `Bearer ${token}` }),
    demo: async () => {
      const res = await http().post('/api/auth/demo').expect(200);
      return { token: res.body.accessToken, userId: res.body.user.id };
    },
  };
}

/** Lấy webauthnToken bằng PIN (đặt PIN nếu chưa có). */
export async function pinToken(
  ctx: TestCtx,
  token: string,
  purpose: 'vault_deposit' | 'vault_release',
  pin = '123456',
): Promise<string> {
  const me = await ctx.http().get('/api/me').set(ctx.auth(token));
  if (!me.body.hasPin) {
    await ctx
      .http()
      .post('/api/auth/pin/set')
      .set(ctx.auth(token))
      .send({ pin })
      .expect(200);
  }
  const res = await ctx
    .http()
    .post('/api/auth/pin/verify')
    .set(ctx.auth(token))
    .send({ pin, purpose })
    .expect(200);
  return res.body.webauthnToken;
}
