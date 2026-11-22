import { createTestApp, TestCtx } from '../helpers/test-app';

jest.setTimeout(60_000);

/**
 * Không giả lập được trình duyệt có passkey thật, nên chỉ kiểm options, challenge
 * và các nhánh lỗi. Luồng Face ID thật cần thử trên điện thoại qua HTTPS.
 */
describe('WebAuthn (e2e)', () => {
  let ctx: TestCtx;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    ({ token, userId } = await ctx.demo());
  });
  afterAll(() => ctx.app.close());

  it('thiếu token → 401', () =>
    ctx.http().post('/api/webauthn/register/options').expect(401));

  it('register/options: trả challenge, chỉ giữ 1 challenge mỗi purpose', async () => {
    const a = await ctx
      .http()
      .post('/api/webauthn/register/options')
      .set(ctx.auth(token))
      .expect(200);
    expect(a.body.challenge).toEqual(expect.any(String));
    expect(a.body.authenticatorSelection.userVerification).toBe('required');
    await ctx
      .http()
      .post('/api/webauthn/register/options')
      .set(ctx.auth(token))
      .expect(200);
    const rows = await ctx.prisma.webauthnChallenge.findMany({
      where: { userId, purpose: 'register' },
    });
    expect(rows).toHaveLength(1);
  });

  it('register/verify với response giả → 403 WEBAUTHN_INVALID, challenge bị xoá (không dùng lại)', async () => {
    await ctx
      .http()
      .post('/api/webauthn/register/options')
      .set(ctx.auth(token))
      .expect(200);
    const res = await ctx
      .http()
      .post('/api/webauthn/register/verify')
      .set(ctx.auth(token))
      .send({
        response: { id: 'x', rawId: 'x', type: 'public-key', response: {} },
      })
      .expect(403);
    expect(res.body.error.code).toBe('WEBAUTHN_INVALID');
    expect(
      await ctx.prisma.webauthnChallenge.count({
        where: { userId, purpose: 'register' },
      }),
    ).toBe(0);
  });

  it('register/verify khi chưa có challenge → 403', async () => {
    await ctx
      .http()
      .post('/api/webauthn/register/verify')
      .set(ctx.auth(token))
      .send({ response: {} })
      .expect(403);
  });

  it('register/verify thiếu response → 400', async () => {
    await ctx
      .http()
      .post('/api/webauthn/register/verify')
      .set(ctx.auth(token))
      .send({})
      .expect(400);
  });

  it('authenticate/options khi chưa có passkey → 403 WEBAUTHN_REQUIRED (gợi ý dùng PIN)', async () => {
    const res = await ctx
      .http()
      .post('/api/webauthn/authenticate/options')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_deposit' })
      .expect(403);
    expect(res.body.error.code).toBe('WEBAUTHN_REQUIRED');
  });

  it('authenticate/options purpose sai → 400', async () => {
    await ctx
      .http()
      .post('/api/webauthn/authenticate/options')
      .set(ctx.auth(token))
      .send({ purpose: 'register' })
      .expect(400);
  });

  it('authenticate/verify với passkey không thuộc user → 403', async () => {
    await ctx.prisma.webauthnCredential.create({
      data: {
        userId,
        credentialId: `cred-${userId}`,
        publicKey: Buffer.from([1, 2, 3]),
        transports: [],
      },
    });
    await ctx
      .http()
      .post('/api/webauthn/authenticate/options')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_deposit' })
      .expect(200);
    await ctx
      .http()
      .post('/api/webauthn/authenticate/verify')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_deposit', response: { id: 'cred-khac' } })
      .expect(403);
  });

  it('authenticate/verify với chữ ký giả → 403, không cấp token', async () => {
    await ctx
      .http()
      .post('/api/webauthn/authenticate/options')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_deposit' })
      .expect(200);
    const before = await ctx.prisma.actionToken.count({ where: { userId } });
    await ctx
      .http()
      .post('/api/webauthn/authenticate/verify')
      .set(ctx.auth(token))
      .send({
        purpose: 'vault_deposit',
        response: {
          id: `cred-${userId}`,
          rawId: `cred-${userId}`,
          type: 'public-key',
          response: {},
        },
      })
      .expect(403);
    expect(await ctx.prisma.actionToken.count({ where: { userId } })).toBe(
      before,
    );
  });

  it('challenge hết hạn → 403', async () => {
    await ctx
      .http()
      .post('/api/webauthn/authenticate/options')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_release' })
      .expect(200);
    await ctx.prisma.webauthnChallenge.updateMany({
      where: { userId, purpose: 'vault_release' },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    const res = await ctx
      .http()
      .post('/api/webauthn/authenticate/verify')
      .set(ctx.auth(token))
      .send({ purpose: 'vault_release', response: { id: `cred-${userId}` } })
      .expect(403);
    expect(res.body.error.message).toMatch(/hết hạn/);
  });
});
