import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

const msg = (key: string) => ({
  message: i18nValidationMessage('validation.vaccinations.' + key),
});
const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateVaccinationDto {
  @ApiProperty({ maxLength: 255, example: 'Rabies' })
  @Transform(trim)
  @IsString(msg('vaccine_name'))
  @IsNotEmpty(msg('vaccine_name'))
  @MaxLength(255, msg('vaccine_name'))
  vaccine_name!: string;

  @ApiProperty({ format: 'date' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, msg('date'))
  @IsDateString({ strict: true }, msg('date'))
  administered_at!: string;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, msg('date'))
  @IsDateString({ strict: true }, msg('date'))
  next_due_at?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Bắt buộc với clinic, tùy chọn với all, không truyền với mine.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('all', msg('medical_record_id'))
  medical_record_id?: string;

  @ApiPropertyOptional({
    maxLength: 255,
    description: 'Chỉ nhập khi không liên kết bệnh án.',
  })
  @Transform(trim)
  @ValidateIf((_, value) => value !== undefined)
  @IsString(msg('clinic_name'))
  @MaxLength(255, msg('clinic_name'))
  administering_clinic_name?: string;

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @Transform(trim)
  @IsOptional()
  @IsString(msg('batch_number'))
  @MaxLength(100, msg('batch_number'))
  batch_number?: string | null;

  @ApiPropertyOptional({ type: String, maxLength: 2000, nullable: true })
  @Transform(trim)
  @IsOptional()
  @IsString(msg('notes'))
  @MaxLength(2000, msg('notes'))
  notes?: string | null;
}
