import { ConfigService } from '@nestjs/config';
import {
  AiClientService,
  AI_CLASSIFY_TIMEOUT_MS,
  AI_TIMEOUT_MS,
} from '../../src/ai-client/ai-client.service';
import type { ChatInput } from '../../src/ai-client/ai-client.types';
import { fallbackExplanation } from '../../src/ai-client/fallback';

const INPUT = {
  riskScore: 80,
  level: 'high' as const,
  reasons: [{ code: 'ESCALATING_TRANSFERS', message: 'x' }],
  transfer: { amount: 8_000_000 },
};

function service(
  env: Record<string, string> = {
    AI_SERVICE_URL: 'http://ai:8000/',
    AI_INTERNAL_KEY: 'k',
  },
) {
  return new AiClientService(new ConfigService(env));
}

function mockFetch(
  impl: (url: string, init: RequestInit) => Promise<Response>,
) {
  return jest.spyOn(global, 'fetch').mockImplementation(impl as any);
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

afterEach(() => jest.restoreAllMocks());

describe('AiClientService', () => {
  it('gửi X-Internal-Key, đúng URL, có timeout 4 giây', async () => {
    const f = mockFetch(() => json({ explanation: 'Câu giải thích.' }));
    const r = await service().explainRisk('u1', INPUT);
    expect(r).toEqual({ explanation: 'Câu giải thích.', scamMatch: undefined });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://ai:8000/v1/explain-risk');
    expect((init.headers as Record<string, string>)['X-Internal-Key']).toBe(
      'k',
    );
    expect(init.signal).toBeDefined();
    expect(AI_TIMEOUT_MS).toBe(4000);
  });

  it('classify chờ AI_CLASSIFY_TIMEOUT_MS (15 s), endpoint khác vẫn 4 giây', async () => {
    mockFetch(() => json({ results: [], explanation: 'x' }));
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    const ai = service();
    await ai.classify('u1', { transactions: [] } as any);
    await ai.explainRisk('u1', INPUT);
    expect(timeout.mock.calls.map((c) => c[0])).toEqual([
      AI_CLASSIFY_TIMEOUT_MS,
      AI_TIMEOUT_MS,
    ]);
    expect(AI_CLASSIFY_TIMEOUT_MS).toBe(15_000);
  });

  it('chưa cấu hình AI_SERVICE_URL → null, không gọi mạng', async () => {
    const f = mockFetch(() => json({}));
    expect(await service({}).explainRisk('u1', INPUT)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    ['HTTP 502', () => json({ error: {} }, 502)],
    ['HTTP 429', () => json({}, 429)],
    ['mất kết nối', () => Promise.reject(new TypeError('fetch failed'))],
    [
      'quá hạn',
      () =>
        Promise.reject(
          Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
        ),
    ],
    [
      'JSON hỏng',
      () => Promise.resolve(new Response('not json', { status: 200 })),
    ],
    ['thiếu explanation', () => json({ scamMatch: null })],
    ['explanation rỗng', () => json({ explanation: '  ' })],
  ])('%s → null (backend dùng dự phòng), gọi đúng 1 lần', async (_, impl) => {
    const f = mockFetch(impl as any);
    expect(await service().explainRisk('u1', INPUT)).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('scamMatch sai dạng thì bỏ, vẫn giữ explanation', async () => {
    mockFetch(() => json({ explanation: 'ok', scamMatch: { id: 1 } }));
    expect(await service().explainRisk('u1', INPUT)).toEqual({
      explanation: 'ok',
      scamMatch: undefined,
    });
  });

  it('cache theo user + payload: lần 2 không gọi lại; user khác thì gọi', async () => {
    const f = mockFetch(() => json({ explanation: 'ok' }));
    const s = service();
    await s.explainRisk('u1', INPUT);
    await s.explainRisk('u1', INPUT);
    expect(f).toHaveBeenCalledTimes(1);
    await s.explainRisk('u2', INPUT);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('không cache kết quả lỗi', async () => {
    const f = mockFetch(() => json({}, 500));
    const s = service();
    await s.explainRisk('u1', INPUT);
    await s.explainRisk('u1', INPUT);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('summarizeMonth: số liệu khác → khoá cache khác', async () => {
    const f = mockFetch(() => json({ summary: 'Tóm tắt' }));
    const s = service();
    const stats = {
      month: '2026-11',
      totalOut: 1,
      totalIn: 0,
      monthlyBudget: 0,
      budgetRemaining: null,
      byCategory: [],
      changeVsLastMonth: null,
    };
    await s.summarizeMonth('u1', stats);
    await s.summarizeMonth('u1', { ...stats, totalOut: 2 });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('chat: cache theo user + câu hỏi + số liệu; số liệu đổi thì gọi lại', async () => {
    const f = mockFetch(() => json({ reply: ' Còn 2.000.000đ. ' }));
    const s = service();
    const input: ChatInput = {
      message: 'Còn bao nhiêu?',
      history: [],
      context: { balance: 1 },
    };
    expect(await s.chat('u1', input)).toBe('Còn 2.000.000đ.');
    await s.chat('u1', input);
    expect(f).toHaveBeenCalledTimes(1);
    await s.chat('u2', input);
    await s.chat('u1', { ...input, context: { balance: 2 } });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('chat: reply rỗng → null, không cache', async () => {
    const f = mockFetch(() => json({ reply: '  ' }));
    const s = service();
    const input: ChatInput = { message: 'x', history: [], context: {} };
    expect(await s.chat('u1', input)).toBeNull();
    await s.chat('u1', input);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('extract: kind trả về khác kind gửi đi → null', async () => {
    mockFetch(() => json({ kind: 'payment_page' }));
    expect(
      await service().extract({ kind: 'invitation', text: 'x' }),
    ).toBeNull();
  });
});

describe('fallbackExplanation', () => {
  it('không có lý do → câu trung tính', () => {
    expect(fallbackExplanation('low', [])).toBe(
      'Chưa thấy dấu hiệu bất thường.',
    );
  });

  it('high: tối đa 2 lý do + 1 câu gợi ý, không quy kết lừa đảo', () => {
    const s = fallbackExplanation('high', [
      { code: 'ESCALATING_TRANSFERS', message: '' },
      { code: 'AMOUNT_UNUSUAL', message: '' },
      { code: 'NEW_RECIPIENT', message: '' },
    ]);
    expect(s.split(/(?<=\.)\s/).length).toBe(3);
    expect(s).toMatch(/két an toàn/);
    expect(s).not.toMatch(/kẻ lừa đảo/);
  });

  it('mã lạ → dùng message của lý do', () => {
    expect(
      fallbackExplanation('medium', [
        { code: 'X', message: 'Thông điệp riêng.' },
      ]),
    ).toContain('Thông điệp riêng.');
  });
});
