import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, ValidateIf } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { CalendarDate } from './create-prescription.dto.js';
import { optionalText } from './optional-text.js';

const whenSent = ValidateIf((_object, value) => value !== undefined);

export class UpdatePrescriptionDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Send null or an empty string to clear.',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString({
    message: i18nValidationMessage('validation.prescriptions.instructions'),
  })
  instructions?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-12-24',
    description: 'Issue date in YYYY-MM-DD format.',
  })
  @whenSent
  @CalendarDate('validation.prescriptions.issued_at')
  issued_at?: string;
}
