import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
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

@ApiTags('insights')
@ApiBearerAuth()
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('monthly')
  monthly(@CurrentUser() user: AuthUser, @Query() q: MonthQueryDto) {
    return this.insights.monthly(user.id, q.month);
  }
}
