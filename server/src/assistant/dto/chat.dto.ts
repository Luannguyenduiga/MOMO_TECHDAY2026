import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ChatTurnDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'], { message: 'role không hợp lệ' })
  role!: 'user' | 'assistant';

  @ApiProperty({ example: 'Tháng này mình chi nhiều nhất vào đâu?' })
  @IsString()
  @MaxLength(2000)
  content!: string;
}

export class ChatDto {
  @ApiProperty({ example: 'Tháng này mình còn tiêu được bao nhiêu?' })
  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập câu hỏi' })
  @MaxLength(1000, { message: 'Câu hỏi tối đa 1000 ký tự' })
  message!: string;

  @ApiPropertyOptional({ type: ChatTurnDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  history?: ChatTurnDto[];
}
