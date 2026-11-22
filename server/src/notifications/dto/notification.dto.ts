import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsObject,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class NotificationDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: NotificationType }) type!: NotificationType;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiPropertyOptional({ type: Object, nullable: true }) action!: unknown;
  @ApiProperty({ example: '2026-11-22T10:30:00+07:00' }) createdAt!: string;
  @ApiProperty() read!: boolean;
}

export class PushKeysDto {
  @ApiProperty() @IsString() @MaxLength(200) p256dh!: string;
  @ApiProperty() @IsString() @MaxLength(100) auth!: string;
}

export class PushSubscribeDto {
  @ApiProperty({ example: 'https://fcm.googleapis.com/fcm/send/...' })
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'endpoint không hợp lệ' },
  )
  @MaxLength(1000)
  endpoint!: string;

  @ApiProperty({ type: PushKeysDto })
  @IsObject({ message: 'keys không hợp lệ' })
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}
