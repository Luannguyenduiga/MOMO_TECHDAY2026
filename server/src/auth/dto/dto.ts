import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'minh@khoanda.vn' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email!: string;

  @ApiProperty({ example: 'demo1234' })
  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập mật khẩu' })
  password!: string;
}

// Jusst demo//
export class MeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'Minh' }) name!: string;
  @ApiProperty({ example: 'minh@khoanda.vn' }) email!: string;
  @ApiProperty({
    example: '8868000001',
    description: 'Số tài khoản KHOANDA để nhận tiền',
  })
  accountNumber!: string;
  @ApiProperty() hasPasskey!: boolean;
  @ApiProperty() hasPin!: boolean;
}

export class AuthResponseDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ type: MeDto }) user!: MeDto;
}

export class RegisterDto {
  @ApiProperty({ example: 'Minh' })
  // class-validator báo lỗi của decorator dưới cùng trước: để "bắt buộc" ở cuối
  @MaxLength(50, { message: 'Tên tối đa 50 ký tự' })
  @MinLength(1, { message: 'Vui lòng nhập tên' })
  @IsString({ message: 'Vui lòng nhập tên' })
  name!: string;

  @ApiProperty({ example: 'minh@khoanda.vn' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email!: string;

  @ApiProperty({ example: 'demo1234', minLength: 6 })
  @IsString()
  @MinLength(6, { message: 'Mật khẩu tối thiểu 6 ký tự' })
  password!: string;
}
