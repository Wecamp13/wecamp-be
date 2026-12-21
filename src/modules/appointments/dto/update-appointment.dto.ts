import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import {
  APPOINTMENT_DATE_EXAMPLE,
  APPOINTMENT_TEXT_MAX_LENGTH,
  IsBookableDate,
  optionalText,
} from './create-appointment.dto.js';

// IsOptional would also let null through, and these columns cannot be cleared:
// an omitted field keeps its value, an explicit null is refused.
const whenSent = ValidateIf((_object, value) => value !== undefined);

/**
 * The fields the requesting customer may change while the request is PENDING.
 * clinic_id, status, requested_by and every review field are not declared, so
 * the controller's pipe refuses them with 400 instead of ignoring them.
 */
export class UpdateAppointmentDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Một thú cưng khác của chính khách hàng.',
  })
  @whenSent
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.pet_id'),
  })
  pet_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Dịch vụ đang hoạt động của cùng phòng khám. Đổi dịch vụ thì tên, giá và thời lượng được chụp lại.',
  })
  @whenSent
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.clinic_service_id'),
  })
  clinic_service_id?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: APPOINTMENT_DATE_EXAMPLE,
    description:
      'Ngày hẹn mới YYYY-MM-DD, từ hôm nay trở đi theo múi giờ của server.',
  })
  @whenSent
  @IsBookableDate()
  appointment_date?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: APPOINTMENT_TEXT_MAX_LENGTH,
    description: 'Gửi null hoặc chuỗi rỗng để xóa.',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({
    message: i18nValidationMessage('validation.appointments.symptoms'),
  })
  @MaxLength(APPOINTMENT_TEXT_MAX_LENGTH, {
    message: i18nValidationMessage('validation.appointments.symptoms'),
  })
  symptoms?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: APPOINTMENT_TEXT_MAX_LENGTH,
    description: 'Gửi null hoặc chuỗi rỗng để xóa.',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({ message: i18nValidationMessage('validation.appointments.notes') })
  @MaxLength(APPOINTMENT_TEXT_MAX_LENGTH, {
    message: i18nValidationMessage('validation.appointments.notes'),
  })
  notes?: string | null;
}
