import { ApiProperty } from '@nestjs/swagger';
export class GetWalletDto {
  @ApiProperty({ description: 'Số dư của ví', example: '1000' })
  balance!: number;
  @ApiProperty({ description: 'Số dư khả dụng của ví', example: '1000' })
  vaultBalance!: number;
}
