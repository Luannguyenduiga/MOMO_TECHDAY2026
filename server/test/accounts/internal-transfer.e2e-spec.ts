import { createTestApp, pinToken, type TestCtx } from '../helpers/test-app';

jest.setTimeout(60_000);

/** Chuyển tiền nội bộ giữa 2 tài khoản KHOANDA. */
describe('Số tài khoản KHOANDA + chuyển nội bộ (e2e)', () => {
  let ctx: TestCtx;
  type User = { token: string; userId: string; account: string };
  let a: User;
  let b: User;

  const newUser = async (): Promise<User> => {
    const u = await ctx.demo();
    const me = await ctx.http().get('/api/me').set(ctx.auth(u.token)).expect(200);
    return { ...u, account: me.body.accountNumber };
  };
  const balance = async (u: User) =>
    (await ctx.http().get('/api/wallet').set(ctx.auth(u.token))).body.balance as number;
  const check = (u: User, account: string, amount: number, note = 'tra tien an trua') =>
    ctx
      .http()
      .post('/api/transfers/check')
      .set(ctx.auth(u.token))
      .send({ recipient: { account, bank: 'KHOANDA', name: 'ai cung duoc' }, amount, note });
  const act = (u: User, body: object) =>
    ctx.http().post('/api/transfers').set(ctx.auth(u.token)).send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    a = await newUser();
    b = await newUser();
  });
  afterAll(() => ctx.app.close());

  it('mỗi user có số tài khoản 10 số, không trùng', () => {
    expect(a.account).toMatch(/^\d{10}$/);
    expect(b.account).toMatch(/^\d{10}$/);
    expect(a.account).not.toBe(b.account);
  });

  describe('GET /api/accounts/lookup', () => {
    const lookup = (u: User, account: string) =>
      ctx.http().get('/api/accounts/lookup').query({ account }).set(ctx.auth(u.token));

    it('trả tên chủ tài khoản dạng IN HOA không dấu', async () => {
      const res = await lookup(a, b.account).expect(200);
      expect(res.body).toEqual({ account: b.account, bank: 'KHOANDA', name: 'MINH' });
    });
    it('không tồn tại → 404', () => lookup(a, '8868999999').expect(404));
    it('sai định dạng → 400', () => lookup(a, '12ab').expect(400));
    it('chính mình → 400', () => lookup(a, a.account).expect(400));
    it('thiếu token → 401', () =>
      ctx.http().get('/api/accounts/lookup').query({ account: b.account }).expect(401));
  });

  it('chuyển cho B: A bị trừ, B được cộng, B có giao dịch "in" và thông báo', async () => {
    const [a0, b0] = [await balance(a), await balance(b)];
    const c = await check(a, b.account, 120_000).expect(200);
    const sent = await act(a, { checkId: c.body.checkId, action: 'send' }).expect(200);
    expect(sent.body.status).toBe('sent');

    expect(await balance(a)).toBe(a0 - 120_000);
    expect(await balance(b)).toBe(b0 + 120_000);

    const txs = await ctx.http().get('/api/transactions').set(ctx.auth(b.token)).expect(200);
    const row = (txs.body.items ?? txs.body).find(
      (t: any) => t.type === 'in' && t.counterparty.account === a.account,
    );
    expect(row).toMatchObject({
      amount: 120_000,
      note: 'tra tien an trua',
      counterparty: { bank: 'KHOANDA', name: 'MINH' },
    });

    const notes = await ctx.http().get('/api/notifications').set(ctx.auth(b.token)).expect(200);
    const list = notes.body.items ?? notes.body;
    expect(list.some((n: any) => n.type === 'money_received' && n.title.includes('120.000'))).toBe(
      true,
    );
  });

  it('tên người nhận lấy từ DB, không dùng tên người gửi gõ', async () => {
    const c = await check(a, b.account, 10_000).expect(200);
    const saved = await ctx.prisma.transferCheck.findUniqueOrThrow({ where: { id: c.body.checkId } });
    expect((saved.payload as any).recipient).toEqual({ account: b.account, bank: 'KHOANDA', name: 'MINH' });
  });

  it('tài khoản KHOANDA không tồn tại → 404; chuyển cho chính mình → 400', async () => {
    await check(a, '8868999999', 10_000).expect(404);
    await check(a, a.account, 10_000).expect(400);
  });

  it('hai lệnh cùng lúc vượt số dư: chỉ một lệnh thành công, B chỉ nhận một lần', async () => {
    await ctx.prisma.user.update({ where: { id: a.userId }, data: { balance: 150_000 } });
    const b0 = await balance(b);
    const c1 = await check(a, b.account, 100_000).expect(200);
    const c2 = await check(a, b.account, 100_000).expect(200);
    const [r1, r2] = await Promise.all([
      act(a, { checkId: c1.body.checkId, action: 'send' }),
      act(a, { checkId: c2.body.checkId, action: 'send' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 402]);
    expect(await balance(a)).toBe(50_000);
    expect(await balance(b)).toBe(b0 + 100_000);
  });

  it('két an toàn: giữ tiền chuyển cho B, hết hạn giữ rồi trả cho B thì B được cộng', async () => {
    await ctx.prisma.user.update({ where: { id: a.userId }, data: { balance: 1_000_000 } });
    const b0 = await balance(b);
    const c = await check(a, b.account, 300_000).expect(200);
    const deposit = await pinToken(ctx, a.token, 'vault_deposit');
    const v = await act(a, {
      checkId: c.body.checkId,
      action: 'vault',
      holdHours: 1,
      webauthnToken: deposit,
    }).expect(200);
    expect(await balance(b)).toBe(b0); // chưa đến tay B

    await ctx.prisma.vaultItem.update({
      where: { id: v.body.vaultItemId },
      data: { holdUntil: new Date(Date.now() - 1000) },
    });
    const release = await pinToken(ctx, a.token, 'vault_release');
    await ctx
      .http()
      .post(`/api/vault/${v.body.vaultItemId}/release`)
      .set(ctx.auth(a.token))
      .send({ target: 'recipient', webauthnToken: release })
      .expect(200);
    expect(await balance(b)).toBe(b0 + 300_000);
  });

  it('chuyển ra ngân hàng ngoài vẫn như cũ: chỉ trừ người gửi', async () => {
    await ctx.prisma.user.update({ where: { id: a.userId }, data: { balance: 500_000 } });
    const b0 = await balance(b);
    const c = await ctx
      .http()
      .post('/api/transfers/check')
      .set(ctx.auth(a.token))
      .send({ recipient: { account: b.account, bank: 'TCB', name: 'NGUYEN VAN A' }, amount: 50_000 })
      .expect(200);
    await act(a, { checkId: c.body.checkId, action: 'send' }).expect(200);
    expect(await balance(a)).toBe(450_000);
    expect(await balance(b)).toBe(b0);
  });
});
