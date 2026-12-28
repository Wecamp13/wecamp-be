import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';

export class ChatRecommendationClinicDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Sunrise Pet Clinic' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  address!: string | null;

  @ApiProperty({ type: String, nullable: true })
  city!: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  logo_url!: string | null;
}

export class ChatRecommendationServiceDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'General Check-up' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  symptoms!: string | null;

  @ApiProperty({
    type: String,
    example: '200000.00',
    description: 'Giá giữ nguyên string từ DB, không tự đổi đơn vị/tiền tệ.',
  })
  price!: string;

  @ApiProperty({ example: 30 })
  duration_minutes!: number;
}

export class ChatRecommendationDto {
  @ApiProperty({ type: ChatRecommendationClinicDto })
  clinic!: ChatRecommendationClinicDto;

  @ApiProperty({ type: ChatRecommendationServiceDto, isArray: true })
  services!: ChatRecommendationServiceDto[];

  @ApiProperty({
    type: String,
    isArray: true,
    example: [
      'Có dịch vụ "General Check-up" phù hợp với triệu chứng tiêu hoá (nôn, tiêu chảy, bỏ ăn)',
    ],
  })
  reasons!: string[];

  @ApiProperty({
    example: 6,
    description: 'Điểm phù hợp nội bộ (triệu chứng + dịch vụ + thành phố).',
  })
  score!: number;

  @ApiProperty({
    enum: ['symptom', 'general_checkup'],
    example: 'symptom',
    description:
      'symptom: khớp triệu chứng với dịch vụ; general_checkup: fallback khám tổng quát khi chưa có dịch vụ chuyên biệt.',
  })
  matched_on!: 'symptom' | 'general_checkup';
}

export class ChatResponseMetaDto {
  @ApiProperty({
    type: String,
    isArray: true,
    example: ['recommend_clinics', 'search_services'],
    description: 'Các tool đã được thực thi cho câu hỏi này.',
  })
  tools_used!: string[];

  @ApiProperty({
    example: false,
    description:
      'true khi Planner phải dùng rule-based fallback hoặc có tool lỗi (câu trả lời vẫn dựa trên dữ liệu thật).',
  })
  degraded!: boolean;
}

export class ChatResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '8f14e45f-ceea-467a-8a9c-2e1f5f1c0a11',
    description: 'Gửi lại session_id này ở các lượt tiếp theo để giữ ngữ cảnh.',
  })
  session_id!: string;

  @ApiProperty({
    example:
      'Hiện tại bên mình có Sunrise Pet Clinic (Ho Chi Minh City) với dịch vụ General Check-up...',
  })
  reply!: string;

  @ApiProperty({
    type: ChatRecommendationDto,
    isArray: true,
    description: 'Thẻ gợi ý phòng khám (rỗng nếu không có recommend_clinics).',
  })
  recommendations!: ChatRecommendationDto[];

  @ApiProperty({ type: ChatResponseMetaDto })
  meta!: ChatResponseMetaDto;
}

export class ChatResponseEnvelopeDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: ChatResponseDto })
  data!: ChatResponseDto;
}
