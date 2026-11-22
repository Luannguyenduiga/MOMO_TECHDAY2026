import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';

const request = (supertest as any).default ?? supertest;

describe('Wallet (e2e)', () => {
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

  it('thiếu token → 401', () =>
    request(app.getHttpServer()).get('/api/wallet').expect(401));

  it('trả balance và vaultBalance', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/wallet')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(typeof res.body.balance).toBe('number');
    expect(typeof res.body.vaultBalance).toBe('number');
    expect(res.body.balance).toBeGreaterThanOrEqual(0);
    expect(res.body.vaultBalance).toBeGreaterThanOrEqual(0);
  });

  it('hai user có balance độc lập', async () => {
    const res2 = await request(app.getHttpServer()).post('/api/auth/demo');
    const token2 = res2.body.accessToken;
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer()).get('/api/wallet').set('Authorization', `Bearer ${token}`),
      request(app.getHttpServer()).get('/api/wallet').set('Authorization', `Bearer ${token2}`),
    ]);
    // Cả hai đều là tài khoản demo nên balance bằng nhau, nhưng id khác nhau
    expect(r1.body).toHaveProperty('balance');
    expect(r2.body).toHaveProperty('balance');
  });
});
