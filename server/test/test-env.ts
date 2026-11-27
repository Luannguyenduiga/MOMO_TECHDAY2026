import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { parseEnv } from 'util';

const ENV_TEST = resolve(__dirname, '../.env.test');

/**
 * Nạp server/.env.test ĐÈ lên biến môi trường hiện có, để test e2e dùng DB riêng.
 * ConfigModule và Prisma không ghi đè biến đã có trong process.env, nên .env (DB dev) không lấn được.
 *
 * Dừng ngay nếu thiếu file hoặc tên DB không chứa "test": không bao giờ chạy test vào DB dev.
 * Trả về tên DB.
 */
export function loadTestEnv(path = ENV_TEST): string {
  if (!existsSync(path)) {
    throw new Error(
      'Thiếu server/.env.test. Copy từ server/.env.test.example và trỏ DATABASE_URL tới DB test (vd. khoanda_test).',
    );
  }
  const vars = parseEnv(readFileSync(path, 'utf8'));
  Object.assign(process.env, vars);

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('server/.env.test chưa có DATABASE_URL');
  const db = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/test/i.test(db)) {
    throw new Error(
      `DATABASE_URL trong .env.test trỏ tới DB "${db}". Tên DB test phải chứa "test" để tránh xoá nhầm dữ liệu dev.`,
    );
  }
  return db;
}
