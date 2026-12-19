import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateBy,
  isDateString,
} from 'class-validator';
import type { ValidationArguments } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { AppointmentStatusEnum } from '../enums/appointment-status.enum.js';

export const APPOINTMENT_SORT_FIELDS = [
  'appointment_date',
  'created_at',
  'status',
] as const;
export type AppointmentSortField = (typeof APPOINTMENT_SORT_FIELDS)[number];

const SORT_ORDERS = ['ASC', 'DESC'] as const;

// Passed to the messages so they list the accepted values from the code, not
// from a copy in the i18n files that would go stale when a value is added.
const SORT_FIELD_VALUES = { values: APPOINTMENT_SORT_FIELDS.join(', ') };
const SORT_ORDER_VALUES = { values: SORT_ORDERS.join(', ') };
const STATUS_VALUES = {
  values: Object.values(AppointmentStatusEnum).join(', '),
};

function isCalendarDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isDateString(value, { strict: true })
  );
}

function CalendarDate(messageKey: string) {
  return ValidateBy(
    { name: 'calendarDate', validator: { validate: isCalendarDate } },
    { message: i18nValidationMessage(messageKey) },
  );
}

// Every base-class rule is declared again so each message has an i18n key;
// class-validator lets a subclass rule replace the inherited one of the same name.
export class QueryAppointmentDto extends BaseListDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsInt({ message: i18nValidationMessage('validation.appointments.page') })
  @Min(1, { message: i18nValidationMessage('validation.appointments.page') })
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100), {
    message: i18nValidationMessage('validation.appointments.page'),
  })
  override page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsInt({ message: i18nValidationMessage('validation.appointments.limit') })
  @Min(1, { message: i18nValidationMessage('validation.appointments.limit') })
  @Max(100, { message: i18nValidationMessage('validation.appointments.limit') })
  override limit = 10;

  @ApiPropertyOptional({
    enum: APPOINTMENT_SORT_FIELDS,
    default: 'created_at',
    description:
      'status sắp theo thứ tự chữ cái của mã trạng thái (CANCELLED, COMPLETED, CONFIRMED, PENDING, REJECTED), không theo vòng đời lịch hẹn. Các lịch hẹn bằng nhau xếp theo id giảm dần.',
  })
  @IsString({
    message: i18nValidationMessage(
      'validation.appointments.sort_by',
      SORT_FIELD_VALUES,
    ),
  })
  @IsIn(APPOINTMENT_SORT_FIELDS, {
    message: i18nValidationMessage(
      'validation.appointments.sort_by',
      SORT_FIELD_VALUES,
    ),
  })
  override sort_by: AppointmentSortField = 'created_at';

  @ApiPropertyOptional({ enum: SORT_ORDERS, default: 'DESC' })
  @IsString({
    message: i18nValidationMessage(
      'validation.appointments.sort_order',
      SORT_ORDER_VALUES,
    ),
  })
  @IsIn(SORT_ORDERS, {
    message: i18nValidationMessage(
      'validation.appointments.sort_order',
      SORT_ORDER_VALUES,
    ),
  })
  override sort_order: 'ASC' | 'DESC' = 'DESC';

  @ApiPropertyOptional({ enum: AppointmentStatusEnum })
  @IsOptional()
  @IsEnum(AppointmentStatusEnum, {
    message: i18nValidationMessage(
      'validation.appointments.status',
      STATUS_VALUES,
    ),
  })
  status?: AppointmentStatusEnum;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Phòng khám ngoài phạm vi được xem của bạn trả về danh sách rỗng.',
  })
  @IsOptional()
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.clinic_id'),
  })
  clinic_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Thú cưng ngoài phạm vi được xem của bạn trả về danh sách rỗng.',
  })
  @IsOptional()
  @IsUUID('all', {
    message: i18nValidationMessage('validation.appointments.pet_id'),
  })
  pet_id?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-01',
    description: 'Ngày hẹn từ ngày này (YYYY-MM-DD, tính cả ngày này).',
  })
  @IsOptional()
  @CalendarDate('validation.appointments.from_date')
  from_date?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-31',
    description:
      'Ngày hẹn đến ngày này (YYYY-MM-DD, tính cả ngày này). Không được trước from_date.',
  })
  @IsOptional()
  @CalendarDate('validation.appointments.to_date')
  @ValidateBy(
    {
      name: 'notBeforeFromDate',
      validator: {
        // Only compares two valid dates; a malformed one already has its own error.
        validate: (value: unknown, args?: ValidationArguments) => {
          const { from_date } = args!.object as QueryAppointmentDto;
          if (!isCalendarDate(value) || !isCalendarDate(from_date)) {
            return true;
          }
          return from_date <= value;
        },
      },
    },
    { message: i18nValidationMessage('validation.appointments.date_range') },
  )
  to_date?: string;
}
