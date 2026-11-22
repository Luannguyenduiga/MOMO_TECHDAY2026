import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * multipart/form-data: `image` (≤ 5 MB) + `ocrText?` (chữ FE đọc bằng Tesseract.js)
 * hoặc JSON: `{ url?, text? }`. `kind` không bắt buộc.
 */
export class QuickCheckDto {
  @ApiPropertyOptional({ example: 'https://shopee-sale.example/flash' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  url?: string;

  @ApiPropertyOptional({
    example: 'Lợi nhuận 30%/ngày, nạp 500k nhận nhiệm vụ',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  text?: string;

  @ApiPropertyOptional({
    description: 'Chữ FE đã đọc từ ảnh bằng Tesseract.js',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  ocrText?: string;

  @ApiPropertyOptional({
    enum: ['invitation', 'payment_page', 'transaction_history'],
    description: 'Mặc định: có url → payment_page, còn lại → invitation',
  })
  @IsOptional()
  @IsIn(['invitation', 'payment_page', 'transaction_history'])
  kind?: 'invitation' | 'payment_page' | 'transaction_history';
}
