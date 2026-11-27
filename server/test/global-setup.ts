// Chạy một lần trước toàn bộ test e2e (jest "globalSetup"):
// đưa schema DB test lên mới nhất, rồi nạp dữ liệu mẫu (báo cáo cộng đồng cho tài khoản lừa đảo,
// tài khoản minh@khoanda.vn) mà một số test dựa vào. Seed xoá rồi tạo lại nên chạy lại an toàn.
import { execSync } from 'child_process';
import { resolve } from 'path';
import { loadTestEnv } from './test-env';

export default function globalSetup(): void {
  const db = loadTestEnv();
  const run = (cmd: string) =>
    execSync(cmd, {
      cwd: resolve(__dirname, '..'),
      env: process.env,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  run('npx prisma migrate deploy');
  run('npx tsx src/prisma/seed.ts');
  console.log(`\n[test] DB: ${db} (đã migrate + seed)`);
}
