/**
 * pnpm seed – nạp dữ liệu mẫu. Chạy lại bao nhiêu lần cũng được (xoá rồi tạo lại).
 *  - Tài khoản đăng nhập cố định: minh@khoanda.vn / demo1234
 *  - Báo cáo cộng đồng cho tài khoản lừa đảo đầu tư
 * Phiên "Dùng thử" (/auth/demo) không dùng tài khoản này mà gọi createDemoAccount() tạo user riêng.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { COMMUNITY_REPORTS, createDemoAccount } from './demo-data';

const SEED_EMAIL = 'minh@khoanda.vn';
const SEED_PASSWORD = 'demo1234';

async function main() {
  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

    const result = await prisma.$transaction(async (tx) => {
      await tx.user.deleteMany({ where: { email: SEED_EMAIL } });
      await tx.report.deleteMany({ where: { reporterId: null } });
      await tx.report.createMany({ data: COMMUNITY_REPORTS });
      return createDemoAccount(tx, {
        email: SEED_EMAIL,
        passwordHash,
        isDemo: false,
      });
    });
    console.log('Seeded user:', result.user.email);
  } catch (error) {
    console.error('Error seeding data:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
