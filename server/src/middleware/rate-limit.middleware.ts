import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../common/app-error';

export type RateLimitOptions = {
  /** Tên nhóm, mỗi nhóm đếm riêng (cùng IP gọi auth và AI không ăn chung lượt). */
  name: string;
  /** Độ dài cửa sổ đếm (ms). */
  windowMs: number;
  /** Số request tối đa trong một cửa sổ cho mỗi IP. */
  max: number;
  /** Số IP tối đa giữ trong bộ nhớ; quá thì dọn bớt mục đã hết hạn. */
  maxKeys?: number;
  now?: () => number;
};

type Bucket = { count: number; resetAt: number };

/**
 * Giới hạn số request theo IP, đếm theo cửa sổ cố định, lưu trong bộ nhớ.
 * Đủ cho 1 instance backend (VPS demo). Chạy nhiều instance thì cần Redis.
 * Vượt giới hạn → 429 `TOO_MANY_REQUESTS`, kèm header `Retry-After` (giây).
 */
export function createRateLimit(opts: RateLimitOptions) {
  const now = opts.now ?? Date.now;
  const maxKeys = opts.maxKeys ?? 10_000;
  const buckets = new Map<string, Bucket>();

  function prune(t: number) {
    for (const [key, b] of buckets) if (b.resetAt <= t) buckets.delete(key);
    // Vẫn đầy (bị dội nhiều IP) thì bỏ mục cũ nhất, tránh tràn bộ nhớ.
    for (const key of buckets.keys()) {
      if (buckets.size < maxKeys) break;
      buckets.delete(key);
    }
  }

  return function rateLimit(req: Request, res: Response, next: NextFunction) {
    const t = now();
    const key = req.ip ?? req.socket?.remoteAddress ?? 'unknown';

    let b = buckets.get(key);
    if (!b || b.resetAt <= t) {
      if (!b && buckets.size >= maxKeys) prune(t);
      b = { count: 0, resetAt: t + opts.windowMs };
      buckets.set(key, b);
    }
    b.count++;

    res.setHeader('X-RateLimit-Limit', String(opts.max));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, opts.max - b.count)),
    );

    if (b.count > opts.max) {
      res.setHeader('Retry-After', String(Math.ceil((b.resetAt - t) / 1000)));
      throw new AppError(
        'TOO_MANY_REQUESTS',
        'Bạn thao tác quá nhanh, thử lại sau ít phút',
      );
    }
    next();
  };
}
