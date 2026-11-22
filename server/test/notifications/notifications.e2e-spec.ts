import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Notifications (e2e)', () => {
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

  describe('GET /api/notifications', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer()).get('/api/notifications').expect(401));

    it('trả mảng notifications', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/notifications')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('chỉ trả notification của user hiện tại', async () => {
      const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
      const token2 = res2.body.accessToken;
      const [r1, r2] = await Promise.all([
        request(app.getHttpServer()).get('/api/notifications').set('Authorization', `Bearer ${token}`),
        request(app.getHttpServer()).get('/api/notifications').set('Authorization', `Bearer ${token2}`),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      // Không lẫn id giữa hai user
      const ids1 = r1.body.map((n: any) => n.id);
      const ids2 = r2.body.map((n: any) => n.id);
      expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
    });
  });

  describe('POST /api/notifications/:id/read', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/notifications/some-id/read')
        .expect(401));

    it('id không tồn tại → 404', () =>
      request(app.getHttpServer())
        .post('/api/notifications/nonexistent-id/read')
        .set('Authorization', `Bearer ${token}`)
        .expect(404));
  });

  describe('POST /api/push/subscribe', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/push/subscribe')
        .send({
          endpoint: 'https://fcm.googleapis.com/fcm/send/test',
          keys: { p256dh: 'key1', auth: 'auth1' },
        })
        .expect(401));

    it('endpoint không phải URL → 400', () =>
      request(app.getHttpServer())
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${token}`)
        .send({
          endpoint: 'not-a-url',
          keys: { p256dh: 'key1', auth: 'auth1' },
        })
        .expect(400));

    it('thiếu keys → 400', () =>
      request(app.getHttpServer())
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${token}`)
        .send({ endpoint: 'https://fcm.googleapis.com/fcm/send/test' })
        .expect(400));

    it('subscribe hợp lệ → 200', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${token}`)
        .send({
          endpoint: `https://fcm.googleapis.com/fcm/send/test-${Date.now()}`,
          keys: { p256dh: 'p256dh_key_value', auth: 'auth_value' },
        })
        .expect(200);
      expect(res.body.ok).toBe(true);
      expect(typeof res.body.pushEnabled).toBe('boolean');
    });
  });
});
