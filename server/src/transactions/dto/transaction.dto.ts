import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Category, CategorySource, TxType } from '@prisma/client'; // TxType là enum dùng cho các loại giao dịch
import { IsEnum, IsOptional, Matches } from 'class-validator';

// Class to represent the counterparty in a transaction
export class BankAccountDto {
  @ApiProperty({ example: 'NGUYEN VAN A' }) name!: string;
  @ApiProperty({ example: '0123456789' }) account!: string;
  @ApiProperty({ example: 'VCB' }) bank!: string;
}

// Check input month format and category enum
export class TransactionDto {
  @ApiPropertyOptional({
    description: 'Tháng theo múi giờ ',
    example: '2026-11',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'Tháng phải có định dạng YYYY-MM',
  })
  month?: string;

  @ApiPropertyOptional({
    enum: Category,
    description: 'Loại giao dịch',
    example: Category.food, // Ví dụ về giá trị hợp lệ từ enum Category
  })
  @IsOptional()
  @IsEnum(Category, { message: 'Loại giao dịch không hợp lệ' })
  category?: Category;
}

// Check output to Swagger
export class TransactionResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: TxType }) type!: TxType;
  @ApiProperty({ example: 250000 }) amount!: number;
  @ApiProperty({ type: BankAccountDto }) counterparty!: BankAccountDto;
  @ApiProperty({ example: 'tien hang' }) note!: string;
  @ApiProperty({ enum: Category }) category!: Category;
  @ApiProperty({
    enum: CategorySource,
    description:
      'Ai xếp nhóm: rule = luật, ai = AI phân loại, user = người dùng tự sửa',
  })
  categorySource!: CategorySource;
  @ApiProperty({ example: '2026-11-18T20:15:00+07:00' }) createdAt!: string;
}

// Check info before update transaction
export class UpdateTransactionDto {
  @ApiProperty({ enum: Category, example: Category.food })
  @IsEnum(Category, { message: 'Nhóm chi tiêu không hợp lệ' })
  category!: Category;
}
