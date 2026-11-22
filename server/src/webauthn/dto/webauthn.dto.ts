import { ApiProperty } from '@nestjs/swagger';
import { ActionPurpose } from '@prisma/client';
import { IsEnum, IsObject } from 'class-validator';

export class AuthenticateOptionsDto {
  @ApiProperty({ enum: ActionPurpose, example: ActionPurpose.vault_deposit })
  @IsEnum(ActionPurpose, { message: 'purpose không hợp lệ' })
  purpose!: ActionPurpose;
}

/** `response` là object trả về từ @simplewebauthn/browser (startRegistration). */
export class RegisterVerifyDto {
  @ApiProperty({ type: Object, description: 'Kết quả startRegistration()' })
  @IsObject({ message: 'response không hợp lệ' })
  response!: Record<string, unknown>;
}

/** `response` là object trả về từ @simplewebauthn/browser (startAuthentication). */
export class AuthenticateVerifyDto {
  @ApiProperty({ enum: ActionPurpose, example: ActionPurpose.vault_deposit })
  @IsEnum(ActionPurpose, { message: 'purpose không hợp lệ' })
  purpose!: ActionPurpose;

  @ApiProperty({ type: Object, description: 'Kết quả startAuthentication()' })
  @IsObject({ message: 'response không hợp lệ' })
  response!: Record<string, unknown>;
}
