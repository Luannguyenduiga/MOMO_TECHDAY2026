import { createHash } from 'crypto';

/** Cache trong bộ nhớ có hạn dùng, giới hạn số mục (bỏ mục cũ nhất khi đầy). */
export class TtlCache<V> {
  private readonly store = new Map<string, { value: V; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 500,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: V): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      // Map giữ thứ tự thêm vào: khoá đầu tiên là cũ nhất
      for (const oldest of this.store.keys()) {
        this.store.delete(oldest);
        break;
      }
    }
    this.store.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

/** Khoá cache ổn định từ nhiều phần (userId, đường dẫn, payload). */
export function cacheKey(...parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
