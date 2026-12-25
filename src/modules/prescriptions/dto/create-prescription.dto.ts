import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  ValidateBy,
  isDateString,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export function optionalText({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
}

export function isCalendarDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isDateString(value, { strict: true })
  );
}

export function CalendarDate(messageKey: string) {
  return ValidateBy(
    { name: 'calendarDate', validator: { validate: isCalendarDate } },
    { message: i18nValidationMessage(messageKey) },
  );
}

export class CreatePrescriptionDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Give with food.',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.instructions'),
  })
  instructions?: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    example: '2026-12-24',
    description: 'Issue date in YYYY-MM-DD format.',
  })
  @CalendarDate('validation.prescriptions.issued_at')
  issued_at!: string;
}
