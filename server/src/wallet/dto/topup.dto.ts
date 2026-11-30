import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const TOPUP_MIN = 10_000;
export const TOPUP_MAX = 50_000_000;
/** Trần số dư ví khi tạo đơn nạp: bản demo công khai, không cho nạp vô hạn. */
export const BALANCE_CAP = 200_000_000;
/** Đơn nạp hết hạn sau 15 phút, giống mã QR động của ví điện tử. */
export const TOPUP_TTL_MS = 15 * 60_000;

export class CreateTopupDto {
  @ApiProperty({ example: 500000, minimum: TOPUP_MIN, maximum: TOPUP_MAX })
  @Max(TOPUP_MAX, { message: 'Mỗi lần nạp tối đa 50.000.000đ' })
  @Min(TOPUP_MIN, { message: 'Mỗi lần nạp tối thiểu 10.000đ' })
  @IsInt({ message: 'Số tiền phải là số nguyên' })
  amount!: number;
}

export class SimulatePaidDto {
  @ApiProperty({
    example: 'Vietcombank',
    description: 'Ngân hàng người dùng chọn để chuyển',
  })
  @MaxLength(50)
  @MinLength(1, { message: 'Vui lòng chọn ngân hàng' })
  @IsString({ message: 'Vui lòng chọn ngân hàng' })
  bank!: string;
}

/** Các trường SePay gửi trong webhook mà backend dùng (https://docs.sepay.vn). */
export class SepayWebhookDto {
  @ApiProperty() @IsNumber() id!: number;
  @ApiProperty() @IsString() gateway!: string;
  @ApiProperty({ enum: ['in', 'out'] }) @IsString() transferType!: string;
  @ApiProperty() @IsNumber() transferAmount!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() content?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() code?: string | null;
}

export class TopupOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'KD8F3A2QX7', description: 'Nội dung chuyển khoản' })
  code!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['pending', 'paid', 'expired', 'cancelled'] })
  status!: 'pending' | 'paid' | 'expired' | 'cancelled';
  @ApiProperty() expiresAt!: string;
  @ApiPropertyOptional() paidAt?: string;
  @ApiProperty({ enum: ['simulated', 'sepay'] }) mode!: 'simulated' | 'sepay';
  @ApiProperty({
    description: 'Chuỗi để vẽ mã QR (VietQR nếu đã cấu hình tài khoản nhận)',
  })
  qrPayload!: string;
  @ApiProperty({
    description: 'true nếu qrPayload là VietQR quét được bằng app ngân hàng',
  })
  qrIsVietQr!: boolean;
  @ApiPropertyOptional({
    description: 'Tài khoản nhận (chỉ có khi đã cấu hình)',
  })
  receiver?: { bankName: string; account: string; accountName: string };
  @ApiPropertyOptional({
    description: 'Số dư ví sau khi nạp (khi status = paid)',
  })
  balance?: number;
}
