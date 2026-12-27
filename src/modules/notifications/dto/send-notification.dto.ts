import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMinSize, IsNotEmpty, IsString, IsUUID } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

const msg = (key: string) => ({
  message: i18nValidationMessage(`validation.notifications.${key}`),
});

const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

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
  // Lowercase, as PostgreSQL returns them, so one id in two cases is one recipient.
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((id: unknown) =>
          typeof id === 'string' ? id.toLowerCase() : id,
        )
      : value,
  )
  @ArrayMinSize(1, msg('recipient_ids'))
  @IsUUID('all', { ...msg('recipient_ids'), each: true })
  recipient_ids!: string[];
}

// Broadcast: the same title and message rules; the server picks the recipients.
export class BroadcastNotificationDto extends OmitType(SendNotificationDto, [
  'recipient_ids',
]) {}
