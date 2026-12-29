import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsInt,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const CLINIC_SERVICE_SYMPTOMS_MAX_LENGTH = 1000;

// Trims optional free text; an empty or whitespace-only value is stored as null.
export function optionalClinicServiceText({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
}

export class CreateClinicServiceDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({
    message: i18nValidationMessage(
      'validation.clinic_services.name_must_be_string',
    ),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('validation.clinic_services.name_required'),
  })
  @MaxLength(255, {
    message: i18nValidationMessage('validation.clinic_services.name_too_long'),
  })
  @ApiProperty({ maxLength: 255, example: 'General consultation' })
  name!: string;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage(
      'validation.clinic_services.description_must_be_string',
    ),
  })
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Initial examination and consultation',
  })
  description?: string | null;

  @IsOptional()
  @Transform(optionalClinicServiceText)
  @IsString({
    message: i18nValidationMessage(
      'validation.clinic_services.symptoms_must_be_string',
    ),
  })
  @MaxLength(CLINIC_SERVICE_SYMPTOMS_MAX_LENGTH, {
    message: i18nValidationMessage(
      'validation.clinic_services.symptoms_too_long',
    ),
  })
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CLINIC_SERVICE_SYMPTOMS_MAX_LENGTH,
    example: 'Sốt, nôn, tiêu chảy, bỏ ăn',
  })
  symptoms?: string | null;

  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    {
      message: i18nValidationMessage(
        'validation.clinic_services.price_must_be_number',
      ),
    },
  )
  @Min(0, {
    message: i18nValidationMessage(
      'validation.clinic_services.price_non_negative',
    ),
  })
  @ApiProperty({ minimum: 0, example: 50 })
  price!: number;

  @IsInt({
    message: i18nValidationMessage(
      'validation.clinic_services.duration_must_be_integer',
    ),
  })
  @Min(1, {
    message: i18nValidationMessage(
      'validation.clinic_services.duration_positive',
    ),
  })
  @ApiProperty({ minimum: 1, example: 30 })
  duration_minutes!: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean({
    message: i18nValidationMessage(
      'validation.clinic_services.is_active_must_be_boolean',
    ),
  })
  @ApiPropertyOptional({ default: true, example: true })
  is_active?: boolean;
}
