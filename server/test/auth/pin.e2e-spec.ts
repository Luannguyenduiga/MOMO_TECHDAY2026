import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Auth PIN (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    const res = await request(app.getHttpServer()).post('/api/auth/demo');
    token = res.body.accessToken;
  });

  afterAll(() => app.close());

  describe('POST /api/auth/pin/set', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .send({ pin: '123456' })
        .expect(401));

    it('PIN không đủ 6 chữ số → 400', () =>
      request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '123' })
        .expect(400));

    it('PIN có chữ cái → 400', () =>
      request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '12345a' })
        .expect(400));

    it('đặt PIN lần đầu thành công', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '123456' })
        .expect(200);
      expect(res.body.ok).toBe(true);
    });

    it('đổi PIN cần currentPin', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '654321' })
        .expect(400);
    });

    it('đổi PIN với currentPin đúng thành công', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '654321', currentPin: '123456' })
        .expect(200);
      expect(res.body.ok).toBe(true);
    });

    it('đổi PIN với currentPin sai → 403', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/pin/set')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '111111', currentPin: '000000' })
        .expect(403);
    });
  });

  describe('POST /api/auth/pin/verify', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/auth/pin/verify')
        .send({ pin: '654321', purpose: 'vault_deposit' })
        .expect(401));

    it('purpose không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/auth/pin/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '654321', purpose: 'invalid_purpose' })
        .expect(400));

    it('PIN đúng → trả webauthnToken', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/pin/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '654321', purpose: 'vault_deposit' })
        .expect(200);
      expect(res.body.webauthnToken).toBeDefined();
      expect(res.body.webauthnToken).toMatch(/^wa_/);
    });

    it('PIN sai → 403', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/pin/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ pin: '000000', purpose: 'vault_deposit' })
        .expect(403);
    });

    it('user chưa đặt PIN → 403', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;
      await request(app.getHttpServer())
        .post('/api/auth/pin/verify')
        .set('Authorization', `Bearer ${token2}`)
        .send({ pin: '123456', purpose: 'vault_deposit' })
        .expect(403);
    });
  });
});
