import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error';
import { toVNIso } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReportDto } from './dto/report.dto';
import { countReporters } from './report-count';
import { SCAM_GUIDES as guides } from './scam-guide';

export type ScamGuide = (typeof guides)[number];

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Mỗi người chỉ báo cáo một tài khoản một lần, để số người báo cáo không bị thổi phồng. */
  async create(userId: string, dto: CreateReportDto) {
    const account = dto.recipientAccount.trim();
    if (dto.transferId) {
      const transfer = await this.prisma.transfer.findFirst({
        where: { id: dto.transferId, userId },
      });
      if (!transfer)
        throw new AppError('NOT_FOUND', 'Không tìm thấy giao dịch chuyển tiền');
    }
    const existing = await this.prisma.report.findFirst({
      where: { reporterId: userId, recipientAccount: account },
    });
    if (existing) {
      throw new AppError(
        'ALREADY_REPORTED',
        'Bạn đã báo cáo tài khoản này rồi',
      );
    }
    const report = await this.prisma.report.create({
      data: {
        reporterId: userId,
        transferId: dto.transferId,
        recipientAccount: account,
        description: dto.description.trim(),
      },
    });
    return {
      id: report.id,
      recipientAccount: report.recipientAccount,
      createdAt: toVNIso(report.createdAt),
      reportCount: await countReporters(this.prisma, account),
    };
  }

  guide(type?: string): ScamGuide | readonly ScamGuide[] {
    if (!type) return guides;
    const g = guides.find((x) => x.type === type);
    if (!g) throw new AppError('NOT_FOUND', 'Không có hướng dẫn cho loại này');
    return g;
  }
}
