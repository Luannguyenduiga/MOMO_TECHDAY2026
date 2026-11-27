import { createTestApp, type TestCtx } from '../helpers/test-app';

// Bật rate limit (mặc định tắt khi NODE_ENV=test) với giới hạn nhỏ để kiểm việc gắn route.
const ENV = {
  RATE_LIMIT_ENABLED: 'true',
  RATE_LIMIT_AUTH_MAX: '2',
  RATE_LIMIT_AI_MAX: '1',
  RATE_LIMIT_GLOBAL_MAX: '1000',
};

describe('Rate limit (e2e)', () => {
  let ctx: TestCtx;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('auth: request thứ 3 trong 1 phút → 429 đúng định dạng lỗi', async () => {
    const body = {
      email: 'khong-ton-tai@khoanda.vn',
      password: 'sai-mat-khau',
    };
    await ctx.http().post('/api/auth/login').send(body).expect(401);
    await ctx.http().post('/api/auth/login').send(body).expect(401);
    const res = await ctx.http().post('/api/auth/login').send(body).expect(429);

    const body429 = res.body as { error: { code: string; message: string } };
    expect(body429.error.code).toBe('TOO_MANY_REQUESTS');
    expect(body429.error.message.length).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('AI: chặn theo nhóm riêng, route thường không bị ảnh hưởng', async () => {
    // Nhóm auth đã hết lượt ở test trên → lấy token trực tiếp không qua /auth/demo không được,
    // nên chỉ kiểm route AI không cần token: middleware chạy trước guard nên vẫn đếm.
    await ctx.http().post('/api/assistant/chat').send({}).expect(401);
    await ctx.http().post('/api/assistant/chat').send({}).expect(429);

    await ctx.http().get('/api/help/scam-guide').expect(200);
  });

  it('/health không bị giới hạn', async () => {
    for (let i = 0; i < 3; i++) await ctx.http().get('/api/health').expect(200);
  });
});
