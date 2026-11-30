import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, TopupOrder } from '@prisma/client';
import { randomInt, timingSafeEqual } from 'crypto';
import { AppError } from '../common/app-error';
import { formatVnd } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import {
  BALANCE_CAP,
  SepayWebhookDto,
  TOPUP_TTL_MS,
  TopupOrderDto,
} from './dto/topup.dto';
import { buildVietQr } from './vietqr';

/** Bỏ chữ dễ nhầm (0/O, 1/I) để người dùng gõ tay nội dung chuyển khoản không sai. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /KD[A-Z2-9]{8}/;

type Mode = 'simulated' | 'sepay';
type Receiver = {
  bin: string;
  bankName: string;
  account: string;
  accountName: string;
};

function newCode(): string {
  let s = 'KD';
  for (let i = 0; i < 8; i++)
    s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/**
 * Nạp tiền theo luồng ví điện tử: tạo đơn + mã QR → người dùng chuyển khoản →
 * ngân hàng xác nhận → cộng ví. "Ngân hàng xác nhận" là webhook SePay (TOPUP_MODE=sepay)
 * hoặc nút "Tôi đã chuyển khoản" giả lập (TOPUP_MODE=simulated, mặc định).
 */
@Injectable()
export class TopupService {
  private readonly logger = new Logger(TopupService.name);
  readonly mode: Mode;
  private readonly receiver: Receiver | null;
  private readonly sepayKey: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.mode =
      config.get<string>('TOPUP_MODE') === 'sepay' ? 'sepay' : 'simulated';
    const bin = config.get<string>('TOPUP_BANK_BIN')?.trim();
    const account = config.get<string>('TOPUP_BANK_ACCOUNT')?.trim();
    this.receiver =
      bin && account
        ? {
            bin,
            account,
            bankName: config.get<string>('TOPUP_BANK_NAME')?.trim() || bin,
            accountName: config.get<string>('TOPUP_ACCOUNT_NAME')?.trim() || '',
          }
        : null;
    this.sepayKey = config.get<string>('SEPAY_WEBHOOK_KEY')?.trim() ?? '';
    if (this.mode === 'sepay' && (!this.receiver || !this.sepayKey)) {
      this.logger.warn(
        'TOPUP_MODE=sepay nhưng thiếu TOPUP_BANK_BIN/TOPUP_BANK_ACCOUNT/SEPAY_WEBHOOK_KEY',
      );
    }
  }

  async create(userId: string, amount: number): Promise<TopupOrderDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { balance: true },
    });
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');
    if (user.balance + amount > BALANCE_CAP)
      throw new AppError(
        'VALIDATION_ERROR',
        `Số dư ví tối đa ${formatVnd(BALANCE_CAP)}`,
      );

    const order = await this.prisma.topupOrder.create({
      data: {
        userId,
        code: newCode(),
        amount,
        expiresAt: new Date(Date.now() + TOPUP_TTL_MS),
      },
    });
    return this.view(order);
  }

  async get(userId: string, id: string): Promise<TopupOrderDto> {
    const order = await this.find(userId, id);
    const balance =
      order.status === 'paid'
        ? (
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { balance: true },
            })
          )?.balance
        : undefined;
    return this.view(order, balance);
  }

  async cancel(userId: string, id: string): Promise<TopupOrderDto> {
    await this.find(userId, id);
    await this.prisma.topupOrder.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'cancelled' },
    });
    return this.get(userId, id);
  }

  /** Giả lập ngân hàng báo "đã nhận tiền". Chỉ dùng khi TOPUP_MODE=simulated. */
  async simulatePaid(
    userId: string,
    id: string,
    bank: string,
  ): Promise<TopupOrderDto> {
    if (this.mode !== 'simulated')
      throw new AppError('NOT_FOUND', 'Chỉ dùng được ở chế độ nạp giả lập');
    const order = await this.find(userId, id);
    if (order.status === 'cancelled')
      throw new AppError('CHECK_EXPIRED', 'Đơn nạp đã bị huỷ');
    if (order.status === 'pending' && order.expiresAt < new Date())
      throw new AppError(
        'CHECK_EXPIRED',
        'Mã QR đã hết hạn, vui lòng tạo mã mới',
      );
    if (order.status === 'pending') {
      await this.prisma.$transaction((tx) =>
        this.credit(tx, order, order.amount, bank.trim(), null),
      );
    }
    return this.get(userId, id);
  }

  /**
   * Webhook SePay: gọi mỗi khi tài khoản nhận có biến động.
   * Luôn trả `{ success: true }` khi đã xử lý xong (kể cả bỏ qua) để SePay không gửi lại.
   */
  async handleSepay(authHeader: string | undefined, body: SepayWebhookDto) {
    if (this.mode !== 'sepay' || !this.sepayKey)
      throw new AppError('NOT_FOUND', 'Webhook chưa bật');
    if (!this.validKey(authHeader))
      throw new AppError('UNAUTHORIZED', 'Sai API key webhook');

    if (body.transferType !== 'in' || !(body.transferAmount > 0))
      return { success: true };
    const text = `${body.code ?? ''} ${body.content ?? ''}`
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const code = CODE_RE.exec(text)?.[0];
    if (!code) {
      this.logger.warn(`SePay #${body.id}: không thấy mã đơn trong nội dung`);
      return { success: true };
    }
    const order = await this.prisma.topupOrder.findUnique({ where: { code } });
    if (!order || order.status === 'paid') return { success: true };

    // Tiền thật đã về tài khoản: cộng đúng số tiền nhận được, kể cả khi đơn đã hết hạn/huỷ.
    if (body.transferAmount !== order.amount)
      this.logger.warn(
        `SePay #${body.id}: đơn ${code} ${order.amount}đ nhưng nhận ${body.transferAmount}đ`,
      );
    try {
      await this.prisma.$transaction((tx) =>
        this.credit(
          tx,
          order,
          body.transferAmount,
          body.gateway,
          String(body.id),
          true,
        ),
      );
    } catch (e) {
      // providerRef trùng = SePay gửi lại cùng một giao dịch
      if ((e as { code?: string }).code !== 'P2002') throw e;
    }
    return { success: true };
  }

  /** Đánh dấu đơn đã trả + cộng ví + ghi giao dịch "in". Đơn đã trả rồi thì không làm gì. */
  private async credit(
    tx: Prisma.TransactionClient,
    order: TopupOrder,
    amount: number,
    bank: string,
    providerRef: string | null,
    anyStatus = false,
  ) {
    const { count } = await tx.topupOrder.updateMany({
      where: {
        id: order.id,
        status: anyStatus ? { not: 'paid' } : 'pending',
      },
      data: { status: 'paid', paidAt: new Date(), bank, providerRef },
    });
    if (count !== 1) return;

    await tx.user.update({
      where: { id: order.userId },
      data: { balance: { increment: amount } },
    });
    const row = await tx.transaction.create({
      data: {
        userId: order.userId,
        type: 'in',
        amount,
        counterpartyName: `Nạp tiền từ ${bank}`,
        counterpartyAccount: 'TOPUP',
        counterpartyBank: bank,
        note: `Nạp tiền vào ví ${order.code}`,
        category: 'other',
      },
    });
    await tx.topupOrder.update({
      where: { id: order.id },
      data: {
        transactionId: row.id,
        ...(amount !== order.amount ? { amount } : {}),
      },
    });
  }

  private async find(userId: string, id: string) {
    const order = await this.prisma.topupOrder.findFirst({
      where: { id, userId },
    });
    if (!order) throw new AppError('NOT_FOUND', 'Không tìm thấy đơn nạp');
    return order;
  }

  private validKey(header: string | undefined): boolean {
    const got = Buffer.from((header ?? '').replace(/^Apikey\s+/i, '').trim());
    const want = Buffer.from(this.sepayKey);
    return got.length === want.length && timingSafeEqual(got, want);
  }

  private view(order: TopupOrder, balance?: number): TopupOrderDto {
    const expired = order.status === 'pending' && order.expiresAt < new Date();
    const r = this.receiver;
    return {
      id: order.id,
      code: order.code,
      amount: order.amount,
      status: expired ? 'expired' : order.status,
      expiresAt: order.expiresAt.toISOString(),
      ...(order.paidAt ? { paidAt: order.paidAt.toISOString() } : {}),
      mode: this.mode,
      // Chưa cấu hình tài khoản nhận thì chỉ là mã demo, tránh ai đó chuyển nhầm tiền thật
      qrPayload: r
        ? buildVietQr({
            bin: r.bin,
            account: r.account,
            amount: order.amount,
            content: order.code,
          })
        : `KHOANDA-DEMO|${order.code}|${order.amount}`,
      qrIsVietQr: Boolean(r),
      ...(r
        ? {
            receiver: {
              bankName: r.bankName,
              account: r.account,
              accountName: r.accountName,
            },
          }
        : {}),
      ...(balance !== undefined ? { balance } : {}),
    };
  }
}
