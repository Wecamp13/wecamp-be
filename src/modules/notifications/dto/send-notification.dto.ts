import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

const msg = (key: string) => ({
  message: i18nValidationMessage(`validation.notifications.${key}`),
});

const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// Lowercase, as PostgreSQL returns them, so one id in two cases is one recipient.
const lowercaseIds = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((id: unknown) =>
        typeof id === 'string' ? id.toLowerCase() : id,
      )
    : value;

export class SendNotificationDto {
  @ApiProperty({
    example: 'Bảo trì hệ thống',
    description: 'Khoảng trắng ở hai đầu được bỏ; không được để trống.',
  })
  @Transform(trimText)
  @IsString(msg('title'))
  @IsNotEmpty(msg('title'))
  title!: string;

  @ApiProperty({
    example: 'Hệ thống tạm ngừng lúc 22:00 tối nay.',
    description: 'Khoảng trắng ở hai đầu được bỏ; không được để trống.',
  })
  @Transform(trimText)
  @IsString(msg('message'))
  @IsNotEmpty(msg('message'))
  message!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    description: 'Người nhận, ít nhất một. Id bị lặp chỉ nhận một thông báo.',
  })
  @Transform(lowercaseIds)
  @ArrayMinSize(1, msg('recipient_ids'))
  @IsUUID('all', { ...msg('recipient_ids'), each: true })
  recipient_ids!: string[];
}

// Broadcast: the same title and message rules; the server picks the recipients.
export class BroadcastNotificationDto extends OmitType(SendNotificationDto, [
  'recipient_ids',
]) {}

// Clinic announcement: the same title and message rules; the list is optional.
export class SendClinicNotificationDto extends BroadcastNotificationDto {
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    minItems: 1,
    description:
      'Bỏ trường này để gửi cho mọi khách hàng của phòng khám. Nếu gửi thì phải có ít nhất một id và mọi id phải là khách hàng của phòng khám; mảng rỗng hoặc null bị từ chối. Id bị lặp chỉ nhận một thông báo.',
  })
  @Transform(lowercaseIds)
  // Not IsOptional, which also accepts null: only leaving the field out may
  // send to every customer.
  @ValidateIf((_dto, value) => value !== undefined)
  @ArrayMinSize(1, msg('recipient_ids'))
  @IsUUID('all', { ...msg('recipient_ids'), each: true })
  recipient_ids?: string[];
}
