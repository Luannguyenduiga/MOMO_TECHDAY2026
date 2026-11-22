import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Số người đã báo cáo một tài khoản. Một người báo cáo nhiều lần chỉ tính 1;
 * báo cáo cộng đồng nạp sẵn (reporterId = null) mỗi dòng tính 1.
 */
export async function countReporters(
  db: Db,
  recipientAccount: string,
): Promise<number> {
  const rows = await db.report.findMany({
    where: { recipientAccount },
    select: { reporterId: true },
  });
  const distinct = new Set(
    rows.filter((r) => r.reporterId).map((r) => r.reporterId),
  );
  return distinct.size + rows.filter((r) => !r.reporterId).length;
}
