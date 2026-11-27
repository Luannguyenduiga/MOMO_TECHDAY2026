import type { Request, Response } from 'express';
import { AppError } from '../../src/common/app-error';
import { createRateLimit } from '../../src/middleware/rate-limit.middleware';

function fakeReqRes(ip: string): {
  req: Request;
  res: Response;
  headers: Record<string, string>;
} {
  const headers: Record<string, string> = {};
  const req = { ip } as unknown as Request;
  const res = {
    setHeader: (k: string, v: string) => (headers[k] = v),
  } as unknown as Response;
  return { req, res, headers };
}

describe('createRateLimit', () => {
  let t: number;
  const now = () => t;
  beforeEach(() => (t = 1_000_000));

  it('cho qua tới max, request thứ max+1 → 429 TOO_MANY_REQUESTS', () => {
    const limit = createRateLimit({ name: 't', windowMs: 60_000, max: 2, now });
    const next = jest.fn();
    const { req, res, headers } = fakeReqRes('1.1.1.1');

    limit(req, res, next);
    limit(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(headers['X-RateLimit-Remaining']).toBe('0');

    let err: unknown;
    try {
      limit(req, res, next);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).getStatus()).toBe(429);
    expect((err as AppError).code).toBe('TOO_MANY_REQUESTS');
    expect(headers['Retry-After']).toBe('60');
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('hết cửa sổ thì đếm lại từ đầu', () => {
    const limit = createRateLimit({ name: 't', windowMs: 60_000, max: 1, now });
    const next = jest.fn();
    const { req, res } = fakeReqRes('1.1.1.1');

    limit(req, res, next);
    expect(() => limit(req, res, next)).toThrow(AppError);
    t += 60_000;
    limit(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('mỗi IP đếm riêng', () => {
    const limit = createRateLimit({ name: 't', windowMs: 60_000, max: 1, now });
    const next = jest.fn();

    limit(fakeReqRes('1.1.1.1').req, fakeReqRes('1.1.1.1').res, next);
    limit(fakeReqRes('2.2.2.2').req, fakeReqRes('2.2.2.2').res, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('không giữ quá maxKeys IP trong bộ nhớ (vẫn cho IP mới qua)', () => {
    const limit = createRateLimit({
      name: 't',
      windowMs: 60_000,
      max: 1,
      maxKeys: 3,
      now,
    });
    const next = jest.fn();
    for (let i = 0; i < 10; i++) {
      const { req, res } = fakeReqRes(`10.0.0.${i}`);
      limit(req, res, next);
    }
    expect(next).toHaveBeenCalledTimes(10);
  });
});
