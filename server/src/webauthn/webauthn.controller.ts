import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { WebauthnTokenDto } from '../auth/dto/pin.dto';
import { CurrentUser, type AuthUser } from '../common/decorators';
import {
  AuthenticateOptionsDto,
  AuthenticateVerifyDto,
  RegisterVerifyDto,
} from './dto/webauthn.dto';
import { WebauthnService } from './webauthn.service';

@ApiTags('webauthn')
@ApiBearerAuth()
@Controller('webauthn')
export class WebauthnController {
  constructor(private readonly webauthn: WebauthnService) {}

  @Post('register/options')
  @HttpCode(200)
  registerOptions(@CurrentUser() user: AuthUser) {
    return this.webauthn.registerOptions(user.id);
  }

  @Post('register/verify')
  @HttpCode(200)
  registerVerify(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterVerifyDto,
  ) {
    return this.webauthn.registerVerify(user.id, dto.response);
  }

  @Post('authenticate/options')
  @HttpCode(200)
  authenticateOptions(
    @CurrentUser() user: AuthUser,
    @Body() dto: AuthenticateOptionsDto,
  ) {
    return this.webauthn.authenticateOptions(user.id, dto.purpose);
  }

  @Post('authenticate/verify')
  @HttpCode(200)
  @ApiOkResponse({ type: WebauthnTokenDto })
  authenticateVerify(
    @CurrentUser() user: AuthUser,
    @Body() dto: AuthenticateVerifyDto,
  ) {
    return this.webauthn.authenticateVerify(user.id, dto.purpose, dto.response);
  }
}
