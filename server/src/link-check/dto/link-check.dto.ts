import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class LinkCheckDto {
  @ApiProperty({ example: 'https://bit.ly/qua-tri-an' })
  @IsString()
  @MinLength(4, { message: 'Vui lòng nhập đường link' })
  @MaxLength(2000, { message: 'Đường link tối đa 2000 ký tự' })
  url!: string;
}
