import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  MAX_AMOUNT,
  MAX_HOLD_HOURS,
  MIN_AMOUNT,
  MIN_HOLD_HOURS,
} from '../../vault/dto/vault.dto';

export class RecipientDto {
  @ApiProperty({ example: '0987654321' })
  @Matches(/^[A-Za-z0-9_]{6,20}$/, { message: 'Số tài khoản không hợp lệ' })
  account!: string;

  @ApiProperty({ example: 'MB' })
  @IsString()
  @MinLength(2, { message: 'Vui lòng chọn ngân hàng' })
  @MaxLength(20)
  bank!: string;

  @ApiProperty({ example: 'TRAN THI B' })
  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập tên người nhận' })
  @MaxLength(100)
  name!: string;
}

export class TransferCheckDto {
  @ApiProperty({ type: RecipientDto })
  @IsObject({ message: 'Vui lòng nhập người nhận' })
  @ValidateNested()
  @Type(() => RecipientDto)
  recipient!: RecipientDto;

  @ApiProperty({ example: 8000000 })
  @IsInt({ message: 'Số tiền phải là số nguyên' })
  @Min(MIN_AMOUNT, { message: 'Số tiền tối thiểu 1.000đ' })
  @Max(MAX_AMOUNT, { message: 'Số tiền tối đa 500.000.000đ' })
  amount!: number;

  @ApiPropertyOptional({ example: 'nap nhiem vu' })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Nội dung tối đa 200 ký tự' })
  note?: string;

  @ApiPropertyOptional({ example: 'https://shop-la.example' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;
}

export class TransferActionDto {
  @ApiProperty({ example: 'chk_1' })
  @IsString()
  checkId!: string;

  @ApiProperty({ enum: ['send', 'vault', 'cancel'] })
  @IsIn(['send', 'vault', 'cancel'], { message: 'action không hợp lệ' })
  action!: 'send' | 'vault' | 'cancel';

  @ApiPropertyOptional({
    example: 24,
    description: 'Bắt buộc khi action = vault',
  })
  @ValidateIf((o: TransferActionDto) => o.action === 'vault')
  @IsInt({ message: 'holdHours phải là số nguyên' })
  @Min(MIN_HOLD_HOURS, { message: 'Giữ tối thiểu 1 giờ' })
  @Max(MAX_HOLD_HOURS, { message: 'Giữ tối đa 168 giờ' })
  holdHours?: number;

  @ApiPropertyOptional({
    example: 'wa_...',
    description: 'Bắt buộc khi action = vault',
  })
  @IsOptional()
  @IsString()
  webauthnToken?: string;
}
