import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';
import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_MESSAGE_MIN_LENGTH,
} from '../chatbot.constants.js';

export class ChatRequestDto {
  @ApiPropertyOptional({
    description:
      'UUID phiên chat do client lưu giữ để gửi lại ở các lượt sau. Bỏ trống để server tạo phiên mới.',
    format: 'uuid',
    example: '8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11',
  })
  @IsOptional()
  @IsUUID()
  session_id?: string;

  @ApiProperty({
    description: 'Tin nhắn người dùng gửi cho trợ lý phòng khám thú y.',
    minLength: CHAT_MESSAGE_MIN_LENGTH,
    maxLength: CHAT_MESSAGE_MAX_LENGTH,
    example: 'Mèo nhà mình bị nôn và bỏ ăn, nên đưa đi khám ở đâu?',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(CHAT_MESSAGE_MIN_LENGTH, CHAT_MESSAGE_MAX_LENGTH)
  message!: string;
}
