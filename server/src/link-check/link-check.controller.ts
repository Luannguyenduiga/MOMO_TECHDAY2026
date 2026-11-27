import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators';
import { LinkCheckDto } from './dto/link-check.dto';
import { LinkCheckService } from './link-check.service';

@ApiTags('link-check')
@ApiBearerAuth()
@Controller('link-check')
export class LinkCheckController {
  constructor(private readonly linkCheck: LinkCheckService) {}

  /** Lần theo link tới trang cuối, chấm rủi ro, AI mô tả trang. Chỉ gọi khi người dùng bấm "Kiểm tra link". */
  @Post()
  @HttpCode(200)
  check(@CurrentUser() user: AuthUser, @Body() dto: LinkCheckDto) {
    return this.linkCheck.check(user.id, dto.url);
  }
}
