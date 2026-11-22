import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

const RECIPIENT = { account: '0987654321', bank: 'MB', name: 'TRAN THI B' };
const AMOUNT = 50_000;

describe('Transfers (e2e)', () => {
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

  describe('POST /api/transfers/check', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .send({ recipient: RECIPIENT, amount: AMOUNT })
        .expect(401));

    it('trả checkId, riskScore, level, explanation', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: AMOUNT })
        .expect(200);
      expect(res.body.checkId).toBeDefined();
      expect(typeof res.body.riskScore).toBe('number');
      expect(['low', 'medium', 'high']).toContain(res.body.level);
      expect(typeof res.body.explanation).toBe('string');
      expect(res.body.explanation.length).toBeGreaterThan(0);
      expect(typeof res.body.unlockAfterSeconds).toBe('number');
      expect(typeof res.body.aiUsed).toBe('boolean');
    });

    it('thiếu recipient → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: AMOUNT })
        .expect(400));

    it('amount âm → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: -1000 })
        .expect(400));

    it('amount = 0 → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: 0 })
        .expect(400));

    it('amount quá lớn → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: 600_000_000 })
        .expect(400));

    it('account không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: { ...RECIPIENT, account: 'ab' }, amount: AMOUNT })
        .expect(400));

    it('riskScore nằm trong [0, 100]', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: AMOUNT })
        .expect(200);
      expect(res.body.riskScore).toBeGreaterThanOrEqual(0);
      expect(res.body.riskScore).toBeLessThanOrEqual(100);
    });
  });

  describe('POST /api/transfers (act)', () => {
    let checkId: string;

    beforeEach(async () => {
      const res = await request(app.getHttpServer())
        .post('/api/transfers/check')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipient: RECIPIENT, amount: AMOUNT });
      checkId = res.body.checkId;
    });

    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/transfers')
        .send({ checkId: 'x', action: 'cancel' })
        .expect(401));

    it('action = cancel → status cancelled', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'cancel' })
        .expect(200);
      expect(res.body.status).toBe('cancelled');
    });

    it('checkId đã dùng → 409', async () => {
      await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'cancel' });
      await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'cancel' })
        .expect(409);
    });

    it('checkId không tồn tại → 404', () =>
      request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId: 'nonexistent-id', action: 'cancel' })
        .expect(404));

    it('action không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'invalid' })
        .expect(400));

    it('action = send → trừ balance, trả transferId', async () => {
      const walletBefore = await request(app.getHttpServer())
        .get('/api/wallet')
        .set('Authorization', `Bearer ${token}`);
      const res = await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'send' })
        .expect(200);
      expect(res.body.status).toBe('sent');
      expect(res.body.transferId).toBeDefined();
      const walletAfter = await request(app.getHttpServer())
        .get('/api/wallet')
        .set('Authorization', `Bearer ${token}`);
      expect(walletAfter.body.balance).toBe(walletBefore.body.balance - AMOUNT);
    });

    it('action = vault không có webauthnToken → 403', async () => {
      await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({ checkId, action: 'vault', holdHours: 24 })
        .expect(403);
    });

    it('user khác không dùng được checkId của user này → 404', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;
      await request(app.getHttpServer())
        .post('/api/transfers')
        .set('Authorization', `Bearer ${token2}`)
        .send({ checkId, action: 'cancel' })
        .expect(404);
    });
  });
});
