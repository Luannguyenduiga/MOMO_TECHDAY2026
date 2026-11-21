import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
const request = (supertest as any).default ?? supertest;
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/health', () => {
    it('trả 200 không cần token', () =>
      request(app.getHttpServer())
        .get('/api/health')
        .expect(200)
        .expect({ ok: true, db: 'up' }));
  });

  describe('POST /api/auth/demo', () => {
    it('trả accessToken và user', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/demo')
        .expect(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.user.id).toBeDefined();
    });

    it('mỗi lần gọi tạo user khác nhau', async () => {
      const [a, b] = await Promise.all([
        request(app.getHttpServer()).post('/api/auth/demo'),
        request(app.getHttpServer()).post('/api/auth/demo'),
      ]);
      expect(a.body.user.id).not.toBe(b.body.user.id);
    });
  });

  describe('POST /api/auth/register', () => {
    const email = `test-${Date.now()}@test.com`;

    it('đăng ký thành công', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Test', email, password: 'password123' })
        .expect(201);
      expect(res.body.accessToken).toBeDefined();
    });

    it('email trùng → 409', () =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Test', email, password: 'password123' })
        .expect(409));

    it('thiếu email → 400', () =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Test', password: 'password123' })
        .expect(400));

    it('password ngắn hơn 6 ký tự → 400', () =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Test', email: 'x@x.com', password: '123' })
        .expect(400));
  });

  describe('POST /api/auth/login', () => {
    const email = `login-${Date.now()}@test.com`;
    const password = 'password123';

    beforeAll(() =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Login Test', email, password }),
    );

    it('đăng nhập thành công', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password })
        .expect(200);
      expect(res.body.accessToken).toBeDefined();
    });

    it('sai mật khẩu → 401', () =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: 'wrong' })
        .expect(401));

    it('email không tồn tại → 401', () =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'notexist@test.com', password })
        .expect(401));

    it('tài khoản demo không login bằng mật khẩu được → 401', async () => {
      const demo = await request(app.getHttpServer()).post('/api/auth/demo');
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: demo.body.user.email, password: 'anything' })
        .expect(401);
    });
  });

  describe('GET /api/me', () => {
    let token: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer()).post('/api/auth/demo');
      token = res.body.accessToken;
    });

    it('trả thông tin user khi có token hợp lệ', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.id).toBeDefined();
      expect(res.body.email).toBeDefined();
    });

    it('thiếu token → 401', () =>
      request(app.getHttpServer()).get('/api/me').expect(401));

    it('token sai → 401', () =>
      request(app.getHttpServer())
        .get('/api/me')
        .set('Authorization', 'Bearer invalid.token.here')
        .expect(401));
  });
});
