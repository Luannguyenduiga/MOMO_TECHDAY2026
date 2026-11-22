import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateReportDto {
  @ApiPropertyOptional({ example: 'tr_1' })
  @IsOptional()
  @IsString()
  transferId?: string;

  @ApiProperty({ example: '0987654321' })
  @Matches(/^[A-Za-z0-9_]{6,20}$/, { message: 'Số tài khoản không hợp lệ' })
  recipientAccount!: string;

  @ApiProperty({ example: 'Bị dụ làm nhiệm vụ, nạp 2 triệu không rút được' })
  @IsString()
  @MinLength(10, { message: 'Mô tả tối thiểu 10 ký tự' })
  @MaxLength(1000, { message: 'Mô tả tối đa 1000 ký tự' })
  description!: string;
}

export class ScamGuideQueryDto {
  @ApiPropertyOptional({ example: 'task' })
  @IsOptional()
  @IsString()
  type?: string;
}
