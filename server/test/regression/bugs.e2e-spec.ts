/**
 * Regression tests cho 5 bugs trong Note.md
 *
 * BUG-01: transactions.controller.ts — @Query('id') -> @Param('id')
 * BUG-02: reports.service.ts — ALREADY_REPORTED thieu trong ErrorCode
 * BUG-03: vault.service.ts — ALREADY_RELEASED thieu trong ErrorCode
 * BUG-04: quick-check.service.ts — UNSUPPORTED_MEDIA thieu trong ErrorCode
 * BUG-05: reports.controller.ts — GET /help/scam-guide thieu @Public()
 */

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';
import { ErrorCode } from '../../src/common/app-error';

const request = (supertest as any).default ?? supertest;

describe('Regression (Note.md bugs)', () => {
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

  // BUG-01
  describe('BUG-01: PATCH /api/transactions/:id/category su dung @Param khong @Query', () => {
    let txId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`);
      txId = res.body[0].id;
    });

    it('cap nhat thanh cong voi id hop le -> 200 va category dung', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'shopping' })
        .expect(200);
      expect(res.body.id).toBe(txId);
      expect(res.body.category).toBe('shopping');
    });

    it('category duoc luu lai - GET list phan anh thay doi', async () => {
      await request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'health' });
      const list = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`);
      const updated = list.body.find((t: any) => t.id === txId);
      expect(updated.category).toBe('health');
    });

    it('id khong ton tai van tra 404 dung', async () => {
      await request(app.getHttpServer())
        .patch('/api/transactions/nonexistent-id/category')
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'food' })
        .expect(404);
    });
  });

  // BUG-02
  describe('BUG-02: ALREADY_REPORTED tra 409 khong crash 500', () => {
    const account = `REG${Date.now()}`;

    beforeAll(async () => {
      await request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: account, description: 'Bao cao lan dau de setup regression' });
    });

    it('ErrorCode co ALREADY_REPORTED = 409', () => {
      expect(ErrorCode['ALREADY_REPORTED']).toBe(409);
    });

    it('bao cao cung tai khoan lan 2 -> 409 khong phai 500', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: account, description: 'Bao cao lan 2 cung tai khoan' })
        .expect(409);
      expect(res.body.error.code).toBe('ALREADY_REPORTED');
      expect(res.body.error.message).toBeDefined();
    });
  });

  // BUG-03
  describe('BUG-03: ALREADY_RELEASED co trong ErrorCode', () => {
    it('ErrorCode co ALREADY_RELEASED = 409', () => {
      expect(ErrorCode['ALREADY_RELEASED']).toBe(409);
    });

    it('release vault item khong ton tai -> 404 khong phai 500', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/vault/nonexistent-id/release')
        .set('Authorization', `Bearer ${token}`)
        .send({ target: 'wallet', webauthnToken: 'wa_test' })
        .expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // BUG-04
  describe('BUG-04: UNSUPPORTED_MEDIA co trong ErrorCode', () => {
    it('ErrorCode co UNSUPPORTED_MEDIA = 415', () => {
      expect(ErrorCode['UNSUPPORTED_MEDIA']).toBe(415);
    });

    it('upload anh sai dinh dang -> khong phai 500', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/quick-check')
        .set('Authorization', `Bearer ${token}`)
        .attach('image', Buffer.from('not an image'), {
          filename: 'test.txt',
          contentType: 'text/plain',
        });
      expect(res.status).not.toBe(500);
      expect([400, 415]).toContain(res.status);
    });
  });

  // BUG-05
  describe('BUG-05: GET /api/help/scam-guide khong can token (@Public)', () => {
    it('khong co token -> 200 khong phai 401', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/help/scam-guide')
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('tra dung cau truc guide co type va title', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/help/scam-guide')
        .expect(200);
      expect(res.body[0]).toHaveProperty('type');
      expect(res.body[0]).toHaveProperty('title');
    });

    it('loc theo type khong can token', async () => {
      const all = await request(app.getHttpServer()).get('/api/help/scam-guide');
      const type = all.body[0]?.type;
      if (!type) return;
      const res = await request(app.getHttpServer())
        .get(`/api/help/scam-guide?type=${type}`)
        .expect(200);
      expect(res.body.type).toBe(type);
    });
  });
});
