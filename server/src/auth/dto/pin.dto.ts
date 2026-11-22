import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionPurpose } from '@prisma/client';
import { IsEnum, IsOptional, Matches } from 'class-validator';

const PIN_RE = /^\d{6}$/;
const PIN_MSG = 'PIN gồm đúng 6 chữ số';

export class SetPinDto {
  @ApiProperty({ example: '123456' })
  @Matches(PIN_RE, { message: PIN_MSG })
  pin!: string;

  @ApiPropertyOptional({
    example: '654321',
    description: 'Bắt buộc khi đã có PIN (đổi PIN)',
  })
  @IsOptional()
  @Matches(PIN_RE, { message: PIN_MSG })
  currentPin?: string;
}

export class VerifyPinDto {
  @ApiProperty({ example: '123456' })
  @Matches(PIN_RE, { message: PIN_MSG })
  pin!: string;

  @ApiProperty({ enum: ActionPurpose, example: ActionPurpose.vault_deposit })
  @IsEnum(ActionPurpose, { message: 'purpose không hợp lệ' })
  purpose!: ActionPurpose;
}

export class WebauthnTokenDto {
  @ApiProperty({ example: 'wa_...' }) webauthnToken!: string;
}
