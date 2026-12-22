import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateBy,
  isDateString,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { todayInAppTimezone } from '../../../common/utils/date.util.js';

export const APPOINTMENT_TEXT_MAX_LENGTH = 1000;

// A week after server start, so the Swagger example never turns into a past date.
// UTC is close enough here and keeps module loading independent of TZ.
export const APPOINTMENT_DATE_EXAMPLE = new Date(
  Date.now() + 7 * 24 * 60 * 60 * 1000,
)
  .toISOString()
  .slice(0, 10);

// Trims optional free text; an empty or whitespace-only value is stored as null.
export function optionalText({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
}

// A YYYY-MM-DD calendar date from today on, in the server's time zone.
export function IsBookableDate() {
  return ValidateBy(
    {
      name: 'appointmentDate',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(value) &&
          isDateString(value, { strict: true }) &&
          value >= todayInAppTimezone(),
      },
    },
    {
      message: i18nValidationMessage(
        'validation.appointments.appointment_date',
      ),
    },
  );
}

export class CreateAppointmentDto {
  @ApiProperty({ format: 'uuid', description: 'Thú cưng của khách hàng.' })
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.pet_id'),
  })
  pet_id!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.clinic_id'),
  })
  clinic_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Dịch vụ đang hoạt động của chính phòng khám đã chọn.',
  })
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.clinic_service_id'),
  })
  clinic_service_id!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    example: APPOINTMENT_DATE_EXAMPLE,
    description:
      'Ngày hẹn YYYY-MM-DD, từ hôm nay trở đi theo múi giờ của server. Chưa có khung giờ ở MVP.',
  })
  @IsBookableDate()
  appointment_date!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: APPOINTMENT_TEXT_MAX_LENGTH,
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
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({ message: i18nValidationMessage('validation.appointments.notes') })
  @MaxLength(APPOINTMENT_TEXT_MAX_LENGTH, {
    message: i18nValidationMessage('validation.appointments.notes'),
  })
  notes?: string | null;
}
