import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import type { PaginationResult } from '../../../common/base/interface/pagination-result.interface.js';
import type { NotificationData } from '../entities/notification.entity.js';
import { NotificationTypeEnum } from '../enums/notification-type.enum.js';

class NotificationRecipientDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  full_name!: string;

  @ApiProperty({ format: 'email' })
  email!: string;
}

export class NotificationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: NotificationTypeEnum })
  type!: NotificationTypeEnum;

  @ApiProperty({ example: 'Appointment confirmed' })
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'Dữ liệu để client dịch nội dung: thông báo lịch hẹn có appointment_id, clinic_id, clinic_name, pet_name, service_name, appointment_date và reason (nếu có); CLINIC_ANNOUNCEMENT có clinic_id, clinic_name; SYSTEM_ANNOUNCEMENT là null.',
  })
  data!: NotificationData | null;

  @ApiProperty()
  is_read!: boolean;

  @ApiProperty({ type: Date, nullable: true })
  read_at!: Date | null;

  @ApiProperty()
  created_at!: Date;

  @ApiPropertyOptional({
    type: NotificationRecipientDto,
    description: 'Người nhận, chỉ có khi người xem là ADMIN.',
  })
  recipient?: NotificationRecipientDto;
}

class NotificationListMetaDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total_pages!: number;
}

export class NotificationListDto implements PaginationResult<NotificationDto> {
  @ApiProperty({ type: [NotificationDto] })
  items!: NotificationDto[];

  @ApiProperty({ type: NotificationListMetaDto })
  meta!: NotificationListMetaDto;
}

export class NotificationListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: NotificationListDto })
  data!: NotificationListDto;
}
