import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateClinicServiceDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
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
  @ApiPropertyOptional({ maxLength: 255, example: 'General consultation' })
  name?: string;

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

  @ValidateIf((_, value: unknown) => value !== undefined)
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
  @ApiPropertyOptional({ minimum: 0, example: 50 })
  price?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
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
  @ApiPropertyOptional({ minimum: 1, example: 30 })
  duration_minutes?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean({
    message: i18nValidationMessage(
      'validation.clinic_services.is_active_must_be_boolean',
    ),
  })
  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}
