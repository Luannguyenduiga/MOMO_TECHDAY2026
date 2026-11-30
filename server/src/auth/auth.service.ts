import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { AppError } from '../common/app-error';
import { createDemoAccount } from '../prisma/demo-data';
import { PrismaService } from '../prisma/prisma.service';
import { AiCategorizerService } from '../transactions/ai-categorizer.service';
import { AuthResponseDto, MeDto } from './dto/dto';

/** Tài khoản dùng thử bị xoá sau khoảng thời gian này */
const DEMO_TTL_HOURS = 24;
/** Hash không khớp mật khẩu nào: tài khoản dùng thử không đăng nhập bằng mật khẩu được */
const NO_PASSWORD = '!demo';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly categorizer: AiCategorizerService,
  ) {}

  //Mỗi lần gọi tạo một user mới với ~3 tháng giao dịch, để nhiều người thử không đè nhau./
  async demo(): Promise<AuthResponseDto> {
    const { user } = await this.prisma.$transaction(
      (tx) =>
        createDemoAccount(tx, {
          email: `demo-${randomUUID().slice(0, 8)}@demo.khoanda.vn`,
          passwordHash: NO_PASSWORD,
          isDemo: true,
        }),
      { timeout: 15_000 },
    );
    // ~200 giao dịch mẫu luật không bắt được: AI phân loại lại ở nền, app mở ngay không phải chờ
    this.categorizer.enqueue(user.id);
    return this.issue(user.id);
  }

  async register(
    name: string,
    email: string,
    password: string,
  ): Promise<AuthResponseDto> {
    const normalized = email.trim().toLowerCase();
    const exists = await this.prisma.user.findUnique({
      where: { email: normalized },
    });
    if (exists) throw new AppError('EMAIL_TAKEN', 'Email này đã được đăng ký');
    const user = await this.prisma.user.create({
      data: {
        name: name.trim(),
        email: normalized,
        passwordHash: await bcrypt.hash(password, 10),
      },
    });
    return this.issue(user.id);
  }

  async login(email: string, password: string): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    const ok =
      user &&
      user.passwordHash !== NO_PASSWORD &&
      (await bcrypt.compare(password, user.passwordHash));
    if (!ok) {
      throw new AppError('UNAUTHORIZED', 'Email hoặc mật khẩu không đúng');
    }
    return this.issue(user.id);
  }

  async me(userId: string): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { webauthnCredentials: true } } },
    });
    // Token còn hạn nhưng user đã bị xoá (ví dụ tài khoản dùng thử hết hạn)
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      accountNumber: user.accountNumber,
      hasPasskey: user._count.webauthnCredentials > 0,
      hasPin: user.pinHash !== null,
    };
  }

  private async issue(userId: string): Promise<AuthResponseDto> {
    const accessToken = await this.jwt.signAsync({ sub: userId });
    return { accessToken, user: await this.me(userId) };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupDemoUsers() {
    const { count } = await this.prisma.user.deleteMany({
      where: {
        isDemo: true,
        createdAt: { lt: new Date(Date.now() - DEMO_TTL_HOURS * 3600_000) },
      },
    });
    if (count) this.logger.log(`Đã xoá ${count} tài khoản dùng thử hết hạn`);
  }
}
