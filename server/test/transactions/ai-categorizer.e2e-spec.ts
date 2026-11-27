import { matchRule } from '../../src/common/categorize';
import {
  AI_BATCH_SIZE,
  AiCategorizerService,
} from '../../src/transactions/ai-categorizer.service';
import { createTestApp, type TestCtx } from '../helpers/test-app';

type ClassifyArg = {
  transactions: {
    id: string;
    counterparty: string;
    note: string;
    amount: number;
  }[];
};

/** AI giả: trả cùng một nhóm cho mọi dòng được hỏi. */
function answerAll(category: string, confidence = 0.9) {
  return (_userId: unknown, input: unknown) =>
    Promise.resolve({
      results: (input as ClassifyArg).transactions.map((t) => ({
        id: t.id,
        category,
        confidence,
      })),
    });
}

describe('AI phân loại lại giao dịch (e2e)', () => {
  let ctx: TestCtx;
  let categorizer: AiCategorizerService;

  beforeAll(async () => {
    ctx = await createTestApp();
    categorizer = ctx.app.get(AiCategorizerService);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await categorizer.idle();
    categorizer.clearCache();
    ctx.ai.reset();
  });

  const classifyCalls = () =>
    ctx.ai.calls
      .filter((c) => c.method === 'classify')
      .map((c) => c.args[1] as ClassifyArg);

  async function txsOf(userId: string) {
    return ctx.prisma.transaction.findMany({ where: { userId } });
  }

  it('dùng thử: giao dịch luật không bắt được → AI, luật bắt được giữ nguyên', async () => {
    ctx.ai.classify = answerAll('health');
    const { userId } = await ctx.demo();
    await categorizer.idle();

    const txs = await txsOf(userId);
    const outs = txs.filter((t) => t.type === 'out');
    const unmatched = outs.filter(
      (t) => !matchRule(t.counterpartyName, t.note),
    );
    const matched = outs.filter((t) => matchRule(t.counterpartyName, t.note));
    expect(unmatched.length).toBeGreaterThan(0);
    expect(matched.length).toBeGreaterThan(0);

    for (const t of unmatched) {
      expect(t.categorySource).toBe('ai');
      expect(t.category).toBe('health');
    }
    for (const t of matched) expect(t.categorySource).toBe('rule');
    for (const t of txs.filter((x) => x.type === 'in'))
      expect(t.categorySource).toBe('rule');
  });

  it('gom cặp (người nhận, nội dung) trùng, lô ≤ AI_BATCH_SIZE (5), id ngắn "1".."n"', async () => {
    ctx.ai.classify = answerAll('food');
    const { userId } = await ctx.demo();
    await categorizer.idle();

    const calls = classifyCalls();
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.transactions.length).toBeLessThanOrEqual(AI_BATCH_SIZE);
      expect(c.transactions.map((t) => t.id)).toEqual(
        c.transactions.map((_, i) => String(i + 1)),
      );
    }
    const sent = calls.reduce((n, c) => n + c.transactions.length, 0);
    const unmatched = (await txsOf(userId)).filter(
      (t) => t.type === 'out' && !matchRule(t.counterpartyName, t.note),
    );
    // Dữ liệu mẫu lặp lại nhiều: số dòng gửi AI ít hơn hẳn số giao dịch
    expect(sent).toBeLessThan(unmatched.length);
  });

  it('phiên dùng thử thứ hai dùng lại kết quả đã có, không gọi AI nữa', async () => {
    ctx.ai.classify = answerAll('bills');
    await ctx.demo();
    await categorizer.idle();
    const first = classifyCalls().length;
    expect(first).toBeGreaterThan(0);

    const { userId } = await ctx.demo();
    await categorizer.idle();
    expect(classifyCalls().length).toBe(first);
    const ai = (await txsOf(userId)).filter((t) => t.categorySource === 'ai');
    expect(ai.length).toBeGreaterThan(0);
    expect(ai.every((t) => t.category === 'bills')).toBe(true);
  });

  it('AI lỗi (null) → giữ nhóm theo luật, không gọi tiếp các lô sau', async () => {
    const { userId } = await ctx.demo(); // FakeAi mặc định trả null
    await categorizer.idle();
    expect(classifyCalls()).toHaveLength(1);
    const txs = await txsOf(userId);
    expect(txs.some((t) => t.categorySource === 'ai')).toBe(false);
  });

  it('bỏ qua nhóm lạ và confidence 0 (AI bỏ sót dòng)', async () => {
    ctx.ai.classify = (_u: unknown, input: unknown) =>
      Promise.resolve({
        results: (input as ClassifyArg).transactions.map((t, i) => ({
          id: t.id,
          category: i % 2 ? 'crypto' : 'food',
          confidence: 0,
        })),
      });
    const { userId } = await ctx.demo();
    await categorizer.idle();
    const txs = await txsOf(userId);
    expect(txs.some((t) => t.categorySource === 'ai')).toBe(false);
  });

  it('người dùng tự sửa trong lúc AI đang chạy → không bị AI ghi đè', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const answer = answerAll('entertainment');
    ctx.ai.classify = async (u: unknown, input: unknown) => {
      await gate;
      return answer(u, input);
    };

    const { token, userId } = await ctx.demo();
    const target = (await txsOf(userId)).find(
      (t) => t.type === 'out' && !matchRule(t.counterpartyName, t.note),
    )!;
    let patchStatus = 0;
    try {
      const res = await ctx
        .http()
        .patch(`/api/transactions/${target.id}/category`)
        .set(ctx.auth(token))
        .send({ category: 'family' });
      patchStatus = res.status;
    } finally {
      release(); // luôn mở cổng, nếu không hàng đợi kẹt và app.close() treo
    }
    await categorizer.idle();
    expect(patchStatus).toBe(200);
    const after = await ctx.prisma.transaction.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(after.category).toBe('family');
    expect(after.categorySource).toBe('user');
  });

  it('chuyển tiền cho người nhận lạ → AI phân loại lại giao dịch mới', async () => {
    const { token, userId } = await ctx.demo();
    await categorizer.idle();
    ctx.ai.reset();
    ctx.ai.classify = answerAll('shopping');

    const recipient = {
      account: '0909123456',
      bank: 'MB',
      name: 'NGUYEN THI LAN',
    };
    const note = 'tien ao khoac';
    expect(matchRule(recipient.name, note)).toBeNull();

    const check = await ctx
      .http()
      .post('/api/transfers/check')
      .set(ctx.auth(token))
      .send({ recipient, amount: 150_000, note })
      .expect(200);
    await ctx
      .http()
      .post('/api/transfers')
      .set(ctx.auth(token))
      .send({
        checkId: (check.body as { checkId: string }).checkId,
        action: 'send',
      })
      .expect(200);
    await categorizer.idle();

    const tx = await ctx.prisma.transaction.findFirstOrThrow({
      where: { userId, counterpartyAccount: recipient.account },
    });
    expect(tx.categorySource).toBe('ai');
    expect(tx.category).toBe('shopping');
    expect(classifyCalls()).toHaveLength(1);
    expect(classifyCalls()[0].transactions).toEqual([
      { id: '1', counterparty: recipient.name, note, amount: 150_000 },
    ]);
  });
});
