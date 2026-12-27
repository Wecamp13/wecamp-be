import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { optionalText } from './optional-text.js';

// Not a business limit: the largest value a PostgreSQL integer column can hold.
export const MAX_DURATION_DAYS = 2147483647;

function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreatePrescriptionItemDto {
  @ApiProperty({ example: 'Amoxicillin' })
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.medication_name'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.medication_name'),
  })
  medication_name!: string;

  @ApiProperty({ example: '250mg' })
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.dosage'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.dosage'),
  })
  dosage!: string;

  @ApiProperty({ example: 'twice daily' })
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.frequency'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.frequency'),
  })
  frequency!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: MAX_DURATION_DAYS,
    example: 7,
  })
  @IsInt({
    message: i18nValidationMessage('validation.prescriptions.duration_days'),
  })
  @Min(1, {
    message: i18nValidationMessage('validation.prescriptions.duration_days'),
  })
  @Max(MAX_DURATION_DAYS, {
    message: i18nValidationMessage('validation.prescriptions.duration_days'),
  })
  duration_days!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Give after meals.',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({
    message: i18nValidationMessage(
      'validation.prescriptions.item_instructions',
    ),
  })
  instructions?: string | null;
}
