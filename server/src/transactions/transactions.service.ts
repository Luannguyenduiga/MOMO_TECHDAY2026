import { Injectable } from '@nestjs/common';
import { Prisma, Transaction } from '@prisma/client';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import {
  TransactionDto,
  TransactionResponseDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';

const VN_OFFSET_MS = 7 * 3600_000; //Độ lệch múi giờ VN (UTC+7) tính bằng ms

/** "2026-11" → [đầu tháng, đầu tháng sau) theo giờ VN, đổi ra UTC để query. */
function monthRangeVN(month: string): { gte: Date; lt: Date } {
  const [y, m] = month.split('-').map(Number); // YYYY-MM
  return {
    gte: new Date(Date.UTC(y, m - 1, 1) - VN_OFFSET_MS), // vd: 00:00:00 01/11/2026
    lt: new Date(Date.UTC(y, m, 1) - VN_OFFSET_MS), // vd: 00:00:00 01/12/2026
  };
}

// Format a Date to a VN ISO string (YYYY-MM-DDTHH:mm:ss+07:00)
function toVNIso(d: Date): string {
  return (
    new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 19) + '+07:00' // Cộng 7h để toISOString() in ra số giờ đúng của VN, cắt bỏ ".000Z" và gắn "+07:00"
  );
}

// Return info of a Transaction as a TransactionResponseDto
function toDto(t: Transaction): TransactionResponseDto {
  return {
    id: t.id,
    type: t.type,
    amount: t.amount,
    counterparty: {
      name: t.counterpartyName,
      account: t.counterpartyAccount,
      bank: t.counterpartyBank,
    },
    note: t.note,
    category: t.category,
    createdAt: toVNIso(t.createdAt),
  };
}

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: string,
    q: TransactionDto,
  ): Promise<TransactionResponseDto[]> {
    const where: Prisma.TransactionWhereInput = { userId };
    if (q.month) where.createdAt = monthRangeVN(q.month);
    if (q.category) where.category = q.category;

    const rows = await this.prisma.transaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toDto);
  }

  async updateCategory(
    userId: string,
    id: string,
    dto: UpdateTransactionDto,
  ): Promise<TransactionResponseDto> {
    const tx = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });
    // Không có hoặc của người khác: đều trả NOT_FOUND
    if (!tx) throw new AppError('NOT_FOUND', 'Không tìm thấy giao dịch');

    const [updated] = await this.prisma.$transaction([
      this.prisma.transaction.update({
        where: { id },
        data: { category: dto.category, categorySource: 'user' },
      }),
      // Ghi nhớ để lần sau giao dịch với cùng người nhận tự vào nhóm này
      this.prisma.categoryOverride.upsert({
        where: {
          userId_counterpartyAccount: {
            userId,
            counterpartyAccount: tx.counterpartyAccount,
          },
        },
        create: {
          userId,
          counterpartyAccount: tx.counterpartyAccount,
          category: dto.category,
        },
        update: { category: dto.category },
      }),
    ]);
    return toDto(updated);
  }
}
