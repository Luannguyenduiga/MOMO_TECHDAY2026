import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadTestEnv } from './test-env';

describe('loadTestEnv (chốt chặn DB test)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'envtest-'));
  const saved = process.env.DATABASE_URL;
  afterEach(() => {
    process.env.DATABASE_URL = saved;
  });

  const file = (name: string, content: string) => {
    const p = join(dir, name);
    writeFileSync(p, content);
    return p;
  };

  it('DB tên có "test" → nạp đè DATABASE_URL, trả tên DB', () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/khoanda';
    const p = file(
      'ok.env',
      'DATABASE_URL="postgresql://u:p@localhost:5432/khoanda_test?schema=public"\n',
    );
    expect(loadTestEnv(p)).toBe('khoanda_test');
    expect(process.env.DATABASE_URL).toContain('/khoanda_test');
  });

  it('DB dev (không có "test") → dừng, không cho chạy', () => {
    const p = file(
      'dev.env',
      'DATABASE_URL="postgresql://u:p@localhost:5432/khoanda"\n',
    );
    expect(() => loadTestEnv(p)).toThrow(/phải chứa "test"/);
  });

  it('thiếu file .env.test → báo cách tạo', () => {
    expect(() => loadTestEnv(join(dir, 'khong-co.env'))).toThrow(
      /\.env\.test\.example/,
    );
  });
});
