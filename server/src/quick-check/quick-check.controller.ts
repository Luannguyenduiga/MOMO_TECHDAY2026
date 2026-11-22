import {
  Body,
  Controller,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators';
import { MAX_IMAGE_BYTES, QuickCheckDto } from './dto/quick-check.dto';
import { QuickCheckService } from './quick-check.service';

@ApiTags('quick-check')
@ApiBearerAuth()
@Controller('quick-check')
export class QuickCheckController {
  constructor(private readonly quickCheck: QuickCheckService) {}

  /** Không khai báo dest → multer giữ ảnh trong bộ nhớ: ảnh không ghi xuống đĩa. Quá 5 MB → 413 IMAGE_TOO_LARGE. */
  @Post()
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  )
  check(
    @CurrentUser() user: AuthUser,
    @Body() dto: QuickCheckDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.quickCheck.check(user.id, dto, image);
  }
}
