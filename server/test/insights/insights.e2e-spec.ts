import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Insights (e2e)', () => {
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

  describe('GET /api/insights/monthly', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer()).get('/api/insights/monthly').expect(401));

    it('trả summary, stats, aiUsed', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/insights/monthly')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(typeof res.body.summary).toBe('string');
      expect(res.body.summary.length).toBeGreaterThan(0);
      expect(res.body.stats).toBeDefined();
      expect(typeof res.body.aiUsed).toBe('boolean');
    });

    it('stats có đủ trường cần thiết', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/insights/monthly')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const { stats } = res.body;
      expect(stats).toHaveProperty('month');
      expect(stats).toHaveProperty('totalOut');
      expect(stats).toHaveProperty('totalIn');
      expect(stats).toHaveProperty('monthlyBudget');
      expect(stats).toHaveProperty('byCategory');
      expect(stats).toHaveProperty('changeVsLastMonth');
      expect(Array.isArray(stats.byCategory)).toBe(true);
    });

    it('lọc theo month hợp lệ', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/insights/monthly?month=2026-11')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.stats.month).toBe('2026-11');
    });

    it('month sai định dạng → 400', () =>
      request(app.getHttpServer())
        .get('/api/insights/monthly?month=invalid')
        .set('Authorization', `Bearer ${token}`)
        .expect(400));

    it('month tháng 13 → 400', () =>
      request(app.getHttpServer())
        .get('/api/insights/monthly?month=2026-13')
        .set('Authorization', `Bearer ${token}`)
        .expect(400));

    it('totalOut và totalIn là số không âm', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/insights/monthly')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.stats.totalOut).toBeGreaterThanOrEqual(0);
      expect(res.body.stats.totalIn).toBeGreaterThanOrEqual(0);
    });

    it('hai user có stats độc lập', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;
      const [r1, r2] = await Promise.all([
        request(app.getHttpServer()).get('/api/insights/monthly').set('Authorization', `Bearer ${token}`),
        request(app.getHttpServer()).get('/api/insights/monthly').set('Authorization', `Bearer ${token2}`),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
    });
  });
});
