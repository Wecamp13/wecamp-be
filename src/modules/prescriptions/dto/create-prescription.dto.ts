import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  ValidateBy,
  ValidateNested,
  isDateString,
  isObject,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { CreatePrescriptionItemDto } from './create-prescription-item.dto.js';
import { optionalText } from './optional-text.js';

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

// Nested validation skips null and array entries, so reject them here.
function isItemList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => isObject(item))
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

  @ApiProperty({
    type: [CreatePrescriptionItemDto],
    minItems: 1,
    description: 'First medications of the prescription. At least one.',
  })
  @ValidateBy(
    { name: 'itemList', validator: { validate: isItemList } },
    { message: i18nValidationMessage('validation.prescriptions.items') },
  )
  @ValidateNested({
    each: true,
    message: i18nValidationMessage('validation.prescriptions.items'),
  })
  @Type(() => CreatePrescriptionItemDto)
  items!: CreatePrescriptionItemDto[];
}
