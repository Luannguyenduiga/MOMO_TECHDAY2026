import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/http-exception.filter';
import { PrismaService } from '../../src/prisma/prisma.service';

const request = (supertest as any).default ?? supertest;

async function makeApp(env: Record<string, string | undefined>) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return app;
}

async function demoToken(app: INestApplication): Promise<string> {
  return (await request(app.getHttpServer()).post('/api/auth/demo')).body
    .accessToken;
}

async function balanceOf(
  app: INestApplication,
  token: string,
): Promise<number> {
  return (
    await request(app.getHttpServer())
      .get('/api/wallet')
      .set('Authorization', `Bearer ${token}`)
  ).body.balance;
}

describe('Nạp tiền – chế độ giả lập (e2e)', () => {
  let app: INestApplication;
  let token: string;
  const api = () => request(app.getHttpServer());
  const auth = (r: any) => r.set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    // Chuỗi rỗng, không xoá biến: xoá thì ConfigModule lấy lại giá trị từ server/.env của máy dev
    app = await makeApp({
      TOPUP_MODE: '',
      TOPUP_BANK_BIN: '',
      TOPUP_BANK_ACCOUNT: '',
    });
    token = await demoToken(app);
  });
  afterAll(() => app.close());

  it('thiếu token → 401', () =>
    api().post('/api/wallet/topup').send({ amount: 100000 }).expect(401));

  it.each([
    [9999, 'dưới mức tối thiểu'],
    [50_000_001, 'trên mức tối đa'],
    [1000.5, 'không phải số nguyên'],
    ['100000', 'là chuỗi'],
  ])('amount %p (%s) → 400', (amount) =>
    auth(api().post('/api/wallet/topup')).send({ amount }).expect(400),
  );

  it('tạo đơn → QR demo, chưa cộng ví; xác nhận → cộng ví + giao dịch "in"', async () => {
    const before = await balanceOf(app, token);
    const created = await auth(api().post('/api/wallet/topup'))
      .send({ amount: 500000 })
      .expect(201);
    expect(created.body).toMatchObject({
      amount: 500000,
      status: 'pending',
      mode: 'simulated',
      qrIsVietQr: false,
    });
    expect(created.body.code).toMatch(/^KD[A-Z2-9]{8}$/);
    expect(created.body.qrPayload).toContain(created.body.code);
    expect(await balanceOf(app, token)).toBe(before);

    const id = created.body.id;
    const paid = await auth(api().post(`/api/wallet/topup/${id}/simulate-paid`))
      .send({ bank: 'Vietcombank' })
      .expect(200);
    expect(paid.body).toMatchObject({
      status: 'paid',
      balance: before + 500000,
    });

    // Bấm lại không cộng lần hai
    await auth(api().post(`/api/wallet/topup/${id}/simulate-paid`))
      .send({ bank: 'Vietcombank' })
      .expect(200);
    expect(await balanceOf(app, token)).toBe(before + 500000);

    const list = await auth(api().get('/api/transactions')).expect(200);
    const row = (list.body.items ?? list.body).find((t: any) =>
      t.note.includes(created.body.code),
    );
    expect(row).toMatchObject({ type: 'in', amount: 500000 });
    expect(row.counterparty.bank).toBe('Vietcombank');
  });

  it('chưa chọn ngân hàng → 400', async () => {
    const { body } = await auth(api().post('/api/wallet/topup')).send({
      amount: 100000,
    });
    await auth(api().post(`/api/wallet/topup/${body.id}/simulate-paid`))
      .send({})
      .expect(400);
  });

  it('đơn đã huỷ không xác nhận được', async () => {
    const { body } = await auth(api().post('/api/wallet/topup')).send({
      amount: 100000,
    });
    const c = await auth(
      api().post(`/api/wallet/topup/${body.id}/cancel`),
    ).expect(200);
    expect(c.body.status).toBe('cancelled');
    await auth(api().post(`/api/wallet/topup/${body.id}/simulate-paid`))
      .send({ bank: 'MB' })
      .expect(410);
  });

  it('đơn hết hạn → status expired, không xác nhận được', async () => {
    const { body } = await auth(api().post('/api/wallet/topup')).send({
      amount: 100000,
    });
    await app.get(PrismaService).topupOrder.update({
      where: { id: body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const g = await auth(api().get(`/api/wallet/topup/${body.id}`)).expect(200);
    expect(g.body.status).toBe('expired');
    await auth(api().post(`/api/wallet/topup/${body.id}/simulate-paid`))
      .send({ bank: 'MB' })
      .expect(410);
  });

  it('không xem được đơn của người khác', async () => {
    const { body } = await auth(api().post('/api/wallet/topup')).send({
      amount: 100000,
    });
    const other = await demoToken(app);
    await api()
      .get(`/api/wallet/topup/${body.id}`)
      .set('Authorization', `Bearer ${other}`)
      .expect(404);
  });

  it('vượt trần số dư 200 triệu → 400', async () => {
    const t = await demoToken(app);
    const me = await api()
      .get('/api/me')
      .set('Authorization', `Bearer ${t}`)
      .expect(200);
    await app.get(PrismaService).user.update({
      where: { id: me.body.id },
      data: { balance: 190_000_000 },
    });
    const send = (amount: number) =>
      api()
        .post('/api/wallet/topup')
        .set('Authorization', `Bearer ${t}`)
        .send({ amount });
    const res = await send(20_000_000).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await send(10_000_000).expect(201); // vừa chạm trần thì được
  });

  it('webhook SePay tắt ở chế độ giả lập → 404', () =>
    api()
      .post('/api/wallet/topup-webhook/sepay')
      .send({
        id: 1,
        gateway: 'MB',
        transferType: 'in',
        transferAmount: 1,
        content: 'x',
      })
      .expect(404));
});

describe('Nạp tiền – chế độ SePay (e2e)', () => {
  const KEY = 'test-sepay-key';
  let app: INestApplication;
  let token: string;
  const api = () => request(app.getHttpServer());
  const hook = (body: object, key = KEY) =>
    api()
      .post('/api/wallet/topup-webhook/sepay')
      .set('Authorization', `Apikey ${key}`)
      .send(body);

  beforeAll(async () => {
    app = await makeApp({
      TOPUP_MODE: 'sepay',
      TOPUP_BANK_BIN: '970422',
      TOPUP_BANK_ACCOUNT: '0123456789',
      TOPUP_BANK_NAME: 'MB Bank',
      TOPUP_ACCOUNT_NAME: 'KHOAN DA',
      SEPAY_WEBHOOK_KEY: KEY,
    });
    token = await demoToken(app);
  });
  afterAll(() => app.close());

  const create = async (amount: number) =>
    (
      await api()
        .post('/api/wallet/topup')
        .set('Authorization', `Bearer ${token}`)
        .send({ amount })
        .expect(201)
    ).body;

  it('đơn có VietQR thật và thông tin tài khoản nhận', async () => {
    const o = await create(200000);
    expect(o.qrIsVietQr).toBe(true);
    expect(o.qrPayload).toContain('970422');
    expect(o.receiver).toEqual({
      bankName: 'MB Bank',
      account: '0123456789',
      accountName: 'KHOAN DA',
    });
  });

  it('không có nút giả lập', async () => {
    const o = await create(100000);
    await api()
      .post(`/api/wallet/topup/${o.id}/simulate-paid`)
      .set('Authorization', `Bearer ${token}`)
      .send({ bank: 'MB' })
      .expect(404);
  });

  it('sai API key → 401, không cộng ví', async () => {
    const o = await create(100000);
    const before = await balanceOf(app, token);
    await hook(
      {
        id: 9001,
        gateway: 'MB',
        transferType: 'in',
        transferAmount: 100000,
        content: o.code,
      },
      'sai',
    ).expect(401);
    expect(await balanceOf(app, token)).toBe(before);
  });

  it('webhook hợp lệ → cộng ví đúng 1 lần dù SePay gửi lại', async () => {
    const o = await create(300000);
    const before = await balanceOf(app, token);
    const ref = Math.floor(Math.random() * 1e9);
    // Ngân hàng hay thêm chữ và bỏ khoảng trắng vào nội dung
    const body = {
      id: ref,
      gateway: 'Vietcombank',
      transferType: 'in',
      transferAmount: 300000,
      content: `MBVCB.123 ${o.code} FT2633`,
    };
    expect((await hook(body).expect(200)).body).toEqual({ success: true });
    await hook(body).expect(200);
    expect(await balanceOf(app, token)).toBe(before + 300000);
    const g = await api()
      .get(`/api/wallet/topup/${o.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(g.body.status).toBe('paid');
  });

  it('nội dung không có mã đơn hoặc tiền ra → bỏ qua, vẫn trả success', async () => {
    const before = await balanceOf(app, token);
    await hook({
      id: 9100,
      gateway: 'MB',
      transferType: 'in',
      transferAmount: 50000,
      content: 'chuyen tien',
    }).expect(200);
    const o = await create(100000);
    await hook({
      id: 9101,
      gateway: 'MB',
      transferType: 'out',
      transferAmount: 100000,
      content: o.code,
    }).expect(200);
    expect(await balanceOf(app, token)).toBe(before);
  });
});
