import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Vault (e2e)', () => {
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

  describe('GET /api/vault', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer()).get('/api/vault').expect(401));

    it('trả mảng vault items', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/vault')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('POST /api/vault/deposit', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .send({ amount: 10000, holdHours: 1, webauthnToken: 'wa_test' })
        .expect(401));

    it('thiếu webauthnToken → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 10000, holdHours: 1 })
        .expect(400));

    it('amount âm → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: -1000, holdHours: 1, webauthnToken: 'wa_test' })
        .expect(400));

    it('holdHours = 0 → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 10000, holdHours: 0, webauthnToken: 'wa_test' })
        .expect(400));

    it('holdHours > 168 → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 10000, holdHours: 169, webauthnToken: 'wa_test' })
        .expect(400));

    it('webauthnToken không hợp lệ → 403', () =>
      request(app.getHttpServer())
        .post('/api/vault/deposit')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 10000, holdHours: 1, webauthnToken: 'wa_invalid' })
        .expect(403));
  });

  describe('POST /api/vault/:id/release', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/vault/nonexistent/release')
        .send({ target: 'wallet', webauthnToken: 'wa_test' })
        .expect(401));

    it('id không tồn tại → 404', () =>
      request(app.getHttpServer())
        .post('/api/vault/nonexistent-id/release')
        .set('Authorization', `Bearer ${token}`)
        .send({ target: 'wallet', webauthnToken: 'wa_test' })
        .expect(404));

    it('target không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/some-id/release')
        .set('Authorization', `Bearer ${token}`)
        .send({ target: 'invalid', webauthnToken: 'wa_test' })
        .expect(400));

    it('thiếu webauthnToken → 400', () =>
      request(app.getHttpServer())
        .post('/api/vault/some-id/release')
        .set('Authorization', `Bearer ${token}`)
        .send({ target: 'wallet' })
        .expect(400));
  });
});
