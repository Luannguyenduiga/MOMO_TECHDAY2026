import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ActionPurpose, ChallengePurpose } from '@prisma/client';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { ActionTokenService } from '../auth/action-token.service';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';

const CHALLENGE_TTL_MS = 5 * 60_000;

/**
 * Face ID / vân tay qua WebAuthn. Server chỉ lưu public key của passkey,
 * không bao giờ nhận dữ liệu khuôn mặt hay vân tay.
 */
@Injectable()
export class WebauthnService {
  private readonly logger = new Logger(WebauthnService.name);
  private readonly rpID: string;
  private readonly rpName: string;
  private readonly origin: string[];

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tokens: ActionTokenService,
  ) {
    this.rpID = config.get<string>('WEBAUTHN_RP_ID') ?? 'localhost';
    this.rpName = config.get<string>('WEBAUTHN_RP_NAME') ?? 'Khoan Da';
    this.origin = (
      config.get<string>('WEBAUTHN_ORIGIN') ?? 'http://localhost:3000'
    )
      .split(',')
      .map((s) => s.trim());
  }

  async registerOptions(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { webauthnCredentials: true },
    });
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');

    const options = await generateRegistrationOptions({
      rpName: this.rpName,
      rpID: this.rpID,
      userName: user.email,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      excludeCredentials: user.webauthnCredentials.map((c) => ({
        id: c.credentialId,
        transports: c.transports as AuthenticatorTransportFuture[],
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
    });
    await this.saveChallenge(userId, 'register', options.challenge);
    return options;
  }

  async registerVerify(userId: string, response: Record<string, unknown>) {
    const challenge = await this.takeChallenge(userId, 'register');
    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verification = await verifyRegistrationResponse({
        response: response as unknown as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        requireUserVerification: true,
      });
    } catch (err) {
      this.logger.warn(`register verify: ${(err as Error).message}`);
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Đăng ký Face ID không thành công',
      );
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Đăng ký Face ID không thành công',
      );
    }
    const { credential } = verification.registrationInfo;
    await this.prisma.webauthnCredential.upsert({
      where: { credentialId: credential.id },
      create: {
        userId,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? [],
      },
      update: {},
    });
    return { verified: true };
  }

  async authenticateOptions(userId: string, purpose: ActionPurpose) {
    const creds = await this.prisma.webauthnCredential.findMany({
      where: { userId },
    });
    if (creds.length === 0) {
      throw new AppError(
        'WEBAUTHN_REQUIRED',
        'Bạn chưa đăng ký Face ID, hãy dùng PIN',
      );
    }
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: creds.map((c) => ({
        id: c.credentialId,
        transports: c.transports as AuthenticatorTransportFuture[],
      })),
      userVerification: 'required',
    });
    await this.saveChallenge(userId, purpose, options.challenge);
    return options;
  }

  async authenticateVerify(
    userId: string,
    purpose: ActionPurpose,
    response: Record<string, unknown>,
  ): Promise<{ webauthnToken: string }> {
    const challenge = await this.takeChallenge(userId, purpose);
    const body = response as unknown as AuthenticationResponseJSON;
    const cred = await this.prisma.webauthnCredential.findFirst({
      where: { userId, credentialId: String(body?.id ?? '') },
    });
    if (!cred)
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Passkey không thuộc tài khoản này',
      );

    let verification: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
      verification = await verifyAuthenticationResponse({
        response: body,
        expectedChallenge: challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        credential: {
          id: cred.credentialId,
          publicKey: new Uint8Array(cred.publicKey),
          counter: cred.counter,
          transports: cred.transports as AuthenticatorTransportFuture[],
        },
        requireUserVerification: true,
      });
    } catch (err) {
      this.logger.warn(`authenticate verify: ${(err as Error).message}`);
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Xác thực Face ID không thành công',
      );
    }
    if (!verification.verified) {
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Xác thực Face ID không thành công',
      );
    }
    await this.prisma.webauthnCredential.update({
      where: { id: cred.id },
      data: { counter: verification.authenticationInfo.newCounter },
    });
    return { webauthnToken: await this.tokens.issue(userId, purpose) };
  }

  // ---------- challenge: mỗi (user, purpose) chỉ giữ 1 challenge, dùng 1 lần ----------

  private async saveChallenge(
    userId: string,
    purpose: ChallengePurpose,
    challenge: string,
  ) {
    await this.prisma.$transaction([
      this.prisma.webauthnChallenge.deleteMany({ where: { userId, purpose } }),
      this.prisma.webauthnChallenge.create({
        data: {
          userId,
          purpose,
          challenge,
          expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
        },
      }),
    ]);
  }

  /** Lấy và xoá challenge; hết hạn hoặc không có thì báo lỗi. */
  private async takeChallenge(
    userId: string,
    purpose: ChallengePurpose,
  ): Promise<string> {
    const row = await this.prisma.webauthnChallenge.findFirst({
      where: { userId, purpose },
      orderBy: { createdAt: 'desc' },
    });
    if (!row)
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Phiên xác thực không tồn tại, thử lại',
      );
    // Xoá có điều kiện: hai request cùng challenge chỉ một request dùng được
    const { count } = await this.prisma.webauthnChallenge.deleteMany({
      where: { id: row.id },
    });
    if (count !== 1 || row.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Phiên xác thực đã hết hạn, thử lại',
      );
    }
    return row.challenge;
  }
}
