import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ActionTokenService } from './action-token.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt/jwt-auth.guard';
import { TransactionsModule } from '../transactions/transactions.module';
import { PinService } from './pin.service';

// Global để transfers, vault, webauthn dùng ActionTokenService mà không import vòng
@Global()
@Module({
  imports: [
    TransactionsModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: 7 * 24 * 3600 }, // 7 ngày
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PinService,
    ActionTokenService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [AuthService, ActionTokenService],
})
export class AuthModule {}
