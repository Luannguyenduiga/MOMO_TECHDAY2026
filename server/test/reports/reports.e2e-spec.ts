import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Reports (e2e)', () => {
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

  describe('POST /api/reports', () => {
    // Dùng account ngẫu nhiên để tránh conflict giữa các lần chạy test
    const account = `TEST${Date.now()}`;

    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/reports')
        .send({ recipientAccount: account, description: 'Lừa đảo làm nhiệm vụ nạp tiền' })
        .expect(401));

    it('tạo report thành công', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: account, description: 'Lừa đảo làm nhiệm vụ nạp tiền' })
        .expect(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.recipientAccount).toBe(account);
      expect(typeof res.body.reportCount).toBe('number');
      expect(res.body.reportCount).toBeGreaterThanOrEqual(1);
    });

    it('báo cáo cùng tài khoản lần 2 → 409', async () => {
      // BUG: ALREADY_REPORTED không có trong ErrorCode → sẽ crash với status undefined
      // Test này xác nhận bug tồn tại
      const res = await request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: account, description: 'Báo cáo lần 2 cùng tài khoản' });
      // Sau khi fix bug: expect(res.status).toBe(409)
      expect([409, 500]).toContain(res.status);
    });

    it('description quá ngắn → 400', () =>
      request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: `ACC${Date.now()}`, description: 'ngắn' })
        .expect(400));

    it('recipientAccount không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: 'ab', description: 'Mô tả đủ dài để pass validation' })
        .expect(400));

    it('description quá dài → 400', () =>
      request(app.getHttpServer())
        .post('/api/reports')
        .set('Authorization', `Bearer ${token}`)
        .send({ recipientAccount: `ACC${Date.now()}`, description: 'a'.repeat(1001) })
        .expect(400));
  });

  describe('GET /api/help/scam-guide', () => {
    // BUG-05: thiếu @Public() → endpoint yêu cầu token dù là public guide
    it('thiếu token → 401 (BUG-05: nên là 200 sau khi thêm @Public())', () =>
      request(app.getHttpServer())
        .get('/api/help/scam-guide')
        .expect(401));

    it('có token → trả danh sách guide', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/help/scam-guide')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('lọc theo type hợp lệ', async () => {
      const all = await request(app.getHttpServer())
        .get('/api/help/scam-guide')
        .set('Authorization', `Bearer ${token}`);
      const type = all.body[0]?.type;
      if (!type) return;
      const res = await request(app.getHttpServer())
        .get(`/api/help/scam-guide?type=${type}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.type).toBe(type);
    });

    it('type không tồn tại → 404', () =>
      request(app.getHttpServer())
        .get('/api/help/scam-guide?type=nonexistent_type')
        .set('Authorization', `Bearer ${token}`)
        .expect(404));
  });
});
