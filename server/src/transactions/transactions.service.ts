import { Injectable } from '@nestjs/common';
import { Prisma, Transaction } from '@prisma/client';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { monthRangeVN, toVNIso } from '../common/time';
import {
  TransactionDto,
  TransactionResponseDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';

// Return info of a Transaction as a TransactionResponseDto
export function toDto(t: Transaction): TransactionResponseDto {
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
    categorySource: t.categorySource,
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
