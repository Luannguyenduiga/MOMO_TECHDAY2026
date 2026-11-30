import type { Prisma } from '@prisma/client';
import { AppError } from '../common/app-error';
import { formatVnd } from '../common/time';

/** Mã "ngân hàng" của tài khoản nội bộ KHOANDA trong recipient.bank. */
export const KHOANDA_BANK = 'KHOANDA';

export const isInternal = (bank: string | undefined) =>
  bank?.trim().toUpperCase() === KHOANDA_BANK;

/** "Nguyễn Thành Luân" → "NGUYEN THANH LUAN" (tên chủ tài khoản kiểu ngân hàng). */
export function toAccountName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

type Db = Pick<Prisma.TransactionClient, 'user'>;

/** Tìm người nhận nội bộ; báo lỗi nếu không có hoặc là chính người gửi. */
export async function findInternalRecipient(
  db: Db,
  senderId: string,
  account: string,
) {
  const user = await db.user.findUnique({
    where: { accountNumber: account.trim() },
    select: { id: true, name: true, accountNumber: true },
  });
  if (!user)
    throw new AppError('NOT_FOUND', 'Không tìm thấy tài khoản KHOANDA này');
  if (user.id === senderId)
    throw new AppError(
      'VALIDATION_ERROR',
      'Không thể chuyển tiền cho chính mình',
    );
  return user;
}

/**
 * Cộng tiền cho người nhận nội bộ trong cùng transaction với phần trừ tiền người gửi:
 * tăng số dư, ghi giao dịch "in", gửi thông báo "Bạn nhận được …".
 */
export async function creditInternalRecipient(
  tx: Prisma.TransactionClient,
  input: { senderId: string; account: string; amount: number; note: string },
): Promise<string> {
  const recipient = await findInternalRecipient(
    tx,
    input.senderId,
    input.account,
  );
  const sender = await tx.user.findUniqueOrThrow({
    where: { id: input.senderId },
    select: { name: true, accountNumber: true },
  });
  const senderName = toAccountName(sender.name);

  await tx.user.update({
    where: { id: recipient.id },
    data: { balance: { increment: input.amount } },
  });
  const row = await tx.transaction.create({
    data: {
      userId: recipient.id,
      type: 'in',
      amount: input.amount,
      counterpartyName: senderName,
      counterpartyAccount: sender.accountNumber,
      counterpartyBank: KHOANDA_BANK,
      note: input.note,
      category: 'transfer',
    },
  });
  await tx.notification.create({
    data: {
      userId: recipient.id,
      type: 'money_received',
      title: `Bạn nhận được ${formatVnd(input.amount)}`,
      body: input.note
        ? `Từ ${senderName}: ${input.note}`
        : `Từ ${senderName} (KHOANDA ${sender.accountNumber})`,
      action: { kind: 'open_transaction', transactionId: row.id },
    },
  });
  return row.id;
}
