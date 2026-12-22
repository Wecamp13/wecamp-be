import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export const REJECTION_REASON_MAX_LENGTH = 500;

const REASON_MESSAGE = i18nValidationMessage('validation.appointments.reason', {
  max: REJECTION_REASON_MAX_LENGTH,
});

export class RejectAppointmentDto {
  @ApiProperty({
    minLength: 1,
    maxLength: REJECTION_REASON_MAX_LENGTH,
    example: 'Phòng khám đã kín lịch vào ngày này.',
    description:
      'Lý do từ chối, bắt buộc. Khoảng trắng ở hai đầu được bỏ đi trước khi kiểm tra độ dài; chuỗi chỉ có khoảng trắng bị từ chối.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: REASON_MESSAGE })
  @Length(1, REJECTION_REASON_MAX_LENGTH, { message: REASON_MESSAGE })
  reason!: string;
}
