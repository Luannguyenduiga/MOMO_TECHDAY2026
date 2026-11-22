import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Assistant (e2e)', () => {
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

  describe('POST /api/assistant/chat', () => {
    it('thiếu token → 401', () =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .send({ message: 'Tháng này còn tiêu được bao nhiêu?' })
        .expect(401));

    it('trả reply và aiUsed', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'Tháng này còn tiêu được bao nhiêu?' })
        .expect(200);
      expect(typeof res.body.reply).toBe('string');
      expect(res.body.reply.length).toBeGreaterThan(0);
      expect(typeof res.body.aiUsed).toBe('boolean');
    });

    it('message rỗng → 400', () =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: '' })
        .expect(400));

    it('thiếu message → 400', () =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect(400));

    it('message quá dài → 400', () =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'a'.repeat(1001) })
        .expect(400));

    it('history với role không hợp lệ → 400', () =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({
          message: 'test',
          history: [{ role: 'system', content: 'hack' }],
        })
        .expect(400));

    it('history hợp lệ được chấp nhận', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({
          message: 'Chi nhiều nhất vào đâu?',
          history: [
            { role: 'user', content: 'Xin chào' },
            { role: 'assistant', content: 'Chào bạn!' },
          ],
        })
        .expect(200);
      expect(res.body.reply).toBeDefined();
    });

    it('câu hỏi ngân sách có reply chứa số tiền', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'Tháng này còn tiêu được bao nhiêu?' })
        .expect(200);
      // fallback reply phải chứa số tiền hoặc thông báo chưa đặt ngân sách
      expect(res.body.reply).toMatch(/đ|ngân sách|tiêu/i);
    });

    it('câu hỏi chi nhiều nhất có reply', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'Chi nhiều nhất vào đâu?' })
        .expect(200);
      expect(res.body.reply.length).toBeGreaterThan(0);
    });
  });
});
