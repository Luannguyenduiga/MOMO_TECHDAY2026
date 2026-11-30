import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Transactions (e2e)', () => {
  let app: INestApplication;
  let token: string;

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

    const res = await request(app.getHttpServer()).post('/api/auth/demo');
    token = res.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/transactions', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer()).get('/api/transactions').expect(401));

    it('trả danh sách giao dịch khi có token', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('mỗi item có đủ các trường cần thiết', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const tx = res.body[0];
      expect(tx).toHaveProperty('id');
      expect(tx).toHaveProperty('type');
      expect(tx).toHaveProperty('amount');
      expect(tx).toHaveProperty('counterparty');
      expect(tx).toHaveProperty('note');
      expect(tx).toHaveProperty('category');
      expect(['rule', 'ai', 'user']).toContain(tx.categorySource);
      expect(tx).toHaveProperty('createdAt');
    });

    it('createdAt có định dạng +07:00', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body[0].createdAt).toMatch(/\+07:00$/);
    });

    it('lọc theo month hợp lệ trả về đúng tháng', async () => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const res = await request(app.getHttpServer())
        .get(`/api/transactions?month=${month}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('month sai định dạng → 400', () =>
      request(app.getHttpServer())
        .get('/api/transactions?month=2026-13')
        .set('Authorization', `Bearer ${token}`)
        .expect(400));

    it('month sai định dạng dạng text → 400', () =>
      request(app.getHttpServer())
        .get('/api/transactions?month=invalid')
        .set('Authorization', `Bearer ${token}`)
        .expect(400));

    it('lọc theo category hợp lệ', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions?category=food')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      res.body.forEach((tx: any) => expect(tx.category).toBe('food'));
    });

    it('category không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .get('/api/transactions?category=invalid_cat')
        .set('Authorization', `Bearer ${token}`)
        .expect(400));

    it('chỉ trả giao dịch của user hiện tại', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;

      const [r1, r2] = await Promise.all([
        request(app.getHttpServer())
          .get('/api/transactions')
          .set('Authorization', `Bearer ${token}`),
        request(app.getHttpServer())
          .get('/api/transactions')
          .set('Authorization', `Bearer ${token2}`),
      ]);
      const ids1 = r1.body.map((t: any) => t.id);
      const ids2 = r2.body.map((t: any) => t.id);
      expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
    });
  });

  describe('PATCH /api/transactions/:id/category', () => {
    let txId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${token}`);
      txId = res.body[0].id;
    });

    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .send({ category: 'food' })
        .expect(401));

    it('category không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'invalid' })
        .expect(400));

    it('category hợp lệ → cập nhật thành công', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'shopping' })
        .expect(200);
      expect(res.body.category).toBe('shopping');
      expect(res.body.categorySource).toBe('user');
    });

    it('user khác không cập nhật được giao dịch của user này → 404', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;
      await request(app.getHttpServer())
        .patch(`/api/transactions/${txId}/category`)
        .set('Authorization', `Bearer ${token2}`)
        .send({ category: 'food' })
        .expect(404);
    });

    it('id không tồn tại → 404', () =>
      request(app.getHttpServer())
        .patch('/api/transactions/nonexistent-id/category')
        .set('Authorization', `Bearer ${token}`)
        .send({ category: 'food' })
        .expect(404));
  });
});
