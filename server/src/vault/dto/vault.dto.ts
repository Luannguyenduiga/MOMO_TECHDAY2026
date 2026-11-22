import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VaultOrigin, VaultStatus } from '@prisma/client';
import { IsIn, IsInt, IsString, Max, Min } from 'class-validator';

export const MIN_HOLD_HOURS = 1;
export const MAX_HOLD_HOURS = 168; // 7 ngày
export const MIN_AMOUNT = 1_000;
export const MAX_AMOUNT = 500_000_000;

export class DepositDto {
  @ApiProperty({ example: 2000000 })
  @IsInt({ message: 'Số tiền phải là số nguyên' })
  @Min(MIN_AMOUNT, { message: 'Số tiền tối thiểu 1.000đ' })
  @Max(MAX_AMOUNT, { message: 'Số tiền tối đa 500.000.000đ' })
  amount!: number;

  @ApiProperty({
    example: 24,
    minimum: MIN_HOLD_HOURS,
    maximum: MAX_HOLD_HOURS,
  })
  @IsInt({ message: 'holdHours phải là số nguyên' })
  @Min(MIN_HOLD_HOURS, { message: 'Giữ tối thiểu 1 giờ' })
  @Max(MAX_HOLD_HOURS, { message: 'Giữ tối đa 168 giờ' })
  holdHours!: number;

  @ApiProperty({ example: 'wa_...' })
  @IsString({ message: 'Cần xác thực Face ID hoặc PIN' })
  webauthnToken!: string;
}

export class ReleaseDto {
  @ApiProperty({ enum: ['wallet', 'recipient'] })
  @IsIn(['wallet', 'recipient'], {
    message: 'target phải là wallet hoặc recipient',
  })
  target!: 'wallet' | 'recipient';

  @ApiProperty({ example: 'wa_...' })
  @IsString({ message: 'Cần xác thực Face ID hoặc PIN' })
  webauthnToken!: string;
}

export class PartyDto {
  @ApiProperty({ example: '0987654321' }) account!: string;
  @ApiProperty({ example: 'MB' }) bank!: string;
  @ApiProperty({ example: 'TRAN THI B' }) name!: string;
}

export class VaultItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 8000000 }) amount!: number;
  @ApiProperty({ enum: VaultOrigin }) origin!: VaultOrigin;
  @ApiPropertyOptional({ type: PartyDto, nullable: true })
  recipient!: PartyDto | null;
  @ApiProperty({ example: '2026-11-21T10:30:00+07:00' }) holdUntil!: string;
  @ApiProperty({ enum: VaultStatus }) status!: VaultStatus;
  @ApiPropertyOptional({ nullable: true }) latestAlert!: string | null;
  @ApiProperty({ example: '2026-11-20T10:30:00+07:00' }) createdAt!: string;
}
