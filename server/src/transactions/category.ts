import type {
  Category,
  CategorySource,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { categorize } from '../common/categorize';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Nhóm chi tiêu cho giao dịch mới: ưu tiên lựa chọn người dùng đã sửa với cùng tài khoản
 * (CategoryOverride), sau đó mới tới luật từ khoá.
 */
export async function resolveCategory(
  db: Db,
  userId: string,
  party: { name: string; account: string },
  note: string,
): Promise<{ category: Category; categorySource: CategorySource }> {
  const override = await db.categoryOverride.findUnique({
    where: {
      userId_counterpartyAccount: {
        userId,
        counterpartyAccount: party.account,
      },
    },
  });
  if (override) return { category: override.category, categorySource: 'user' };
  return { category: categorize(party.name, note), categorySource: 'rule' };
}
