import { Body, Controller, Get, HttpCode, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { CurrentUser, type AuthUser } from '../common/decorators';
import { InsightsService } from './insights.service';

export class MonthQueryDto {
  @ApiPropertyOptional({
    example: '2026-11',
    description: 'Mặc định tháng hiện tại (giờ VN)',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'Tháng phải có định dạng YYYY-MM',
  })
  month?: string;
}

export class SetBudgetDto {
  @ApiProperty({
    example: 13000000,
    description: 'Ngân sách tháng (đồng). 0 = bỏ ngân sách',
  })
  @IsInt({ message: 'Ngân sách phải là số nguyên' })
  @Min(0, { message: 'Ngân sách không được âm' })
  @Max(1000000000, { message: 'Ngân sách quá lớn' })
  monthlyBudget!: number;
}

@ApiTags('insights')
@ApiBearerAuth()
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('monthly')
  monthly(@CurrentUser() user: AuthUser, @Query() q: MonthQueryDto) {
    return this.insights.monthly(user.id, q.month);
  }

  @Get('budget')
  budget(@CurrentUser() user: AuthUser, @Query() q: MonthQueryDto) {
    return this.insights.budget(user.id, q.month);
  }

  @Patch('budget')
  @HttpCode(200)
  setBudget(@CurrentUser() user: AuthUser, @Body() dto: SetBudgetDto) {
    return this.insights.setBudget(user.id, dto.monthlyBudget);
  }
}
