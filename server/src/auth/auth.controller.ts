import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type AuthUser } from '../common/decorators';
import { AuthResponseDto, LoginDto, MeDto, RegisterDto } from './dto/dto';
import { SetPinDto, VerifyPinDto, WebauthnTokenDto } from './dto/pin.dto';
import { PinService } from './pin.service';

@ApiTags('auth')
@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly pin: PinService,
  ) {}

  @Public()
  @Post('auth/demo')
  @HttpCode(200)
  @ApiOkResponse({ type: AuthResponseDto })
  demo() {
    return this.auth.demo();
  }

  @Public()
  @Post('auth/register')
  @HttpCode(201)
  @ApiCreatedResponse({ type: AuthResponseDto })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto.name, dto.email, dto.password);
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  @ApiOkResponse({ type: AuthResponseDto })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOkResponse({ type: MeDto })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  /** Đặt PIN lần đầu, hoặc đổi PIN (cần currentPin). */
  @ApiBearerAuth()
  @Post('auth/pin/set')
  @HttpCode(200)
  setPin(@CurrentUser() user: AuthUser, @Body() dto: SetPinDto) {
    return this.pin.set(user.id, dto.pin, dto.currentPin);
  }

  /** PIN đúng → webauthnToken (2 phút, dùng 1 lần, gắn purpose), dùng thay Face ID. */
  @ApiBearerAuth()
  @Post('auth/pin/verify')
  @HttpCode(200)
  @ApiOkResponse({ type: WebauthnTokenDto })
  verifyPin(@CurrentUser() user: AuthUser, @Body() dto: VerifyPinDto) {
    return this.pin.verify(user.id, dto.pin, dto.purpose);
  }
}
