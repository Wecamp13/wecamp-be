import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { optionalText } from './create-prescription.dto.js';

const whenSent = ValidateIf((_object, value) => value !== undefined);

function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdatePrescriptionItemDto {
  @ApiPropertyOptional({ example: 'Amoxicillin' })
  @whenSent
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.medication_name'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.medication_name'),
  })
  medication_name?: string;

  @ApiPropertyOptional({ example: '250mg' })
  @whenSent
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.dosage'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.dosage'),
  })
  dosage?: string;

  @ApiPropertyOptional({ example: 'twice daily' })
  @whenSent
  @Transform(trimText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.frequency'),
  })
  @Matches(/\S/, {
    message: i18nValidationMessage('validation.prescriptions.frequency'),
  })
  frequency?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, example: 7 })
  @whenSent
  @IsInt({
    message: i18nValidationMessage('validation.prescriptions.duration_days'),
  })
  @Min(1, {
    message: i18nValidationMessage('validation.prescriptions.duration_days'),
  })
  duration_days?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Send null or an empty string to clear.',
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
