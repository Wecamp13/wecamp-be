import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export const CANCELLATION_REASON_MAX_LENGTH = 500;

const REASON_MESSAGE = i18nValidationMessage(
  'validation.appointments.cancellation_reason',
  { max: CANCELLATION_REASON_MAX_LENGTH },
);

export class CancelAppointmentDto {
  @ApiPropertyOptional({
    // string | null is emitted as Object metadata, so the type is given here.
    type: String,
    maxLength: CANCELLATION_REASON_MAX_LENGTH,
    nullable: true,
    example: 'Thú cưng đã khỏe, không cần khám nữa.',
    description:
      'Lý do hủy, không bắt buộc. Khoảng trắng ở hai đầu được bỏ đi trước khi kiểm tra độ dài; lý do rỗng hoặc chỉ có khoảng trắng được lưu là null.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString({ message: REASON_MESSAGE })
  @MaxLength(CANCELLATION_REASON_MAX_LENGTH, { message: REASON_MESSAGE })
  reason?: string | null;
}
