import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_MESSAGE_MIN_LENGTH,
} from '../chatbot.constants.js';
import type { ChatLanguage } from '../utils/language.util.js';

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

  @ApiPropertyOptional({
    description:
      'Ngôn ngữ giao diện/người dùng (vi hoặc en). Dùng làm fallback khi không nhận diện được ngôn ngữ từ tin nhắn, để kết quả tool trả đúng ngôn ngữ.',
    enum: ['vi', 'en'],
    default: 'vi',
    example: 'en',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsOptional()
  @IsIn(['vi', 'en'])
  locale?: ChatLanguage;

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
