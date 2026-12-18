import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class CreateClinicDto {
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_name'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_name'),
  })
  @ApiProperty({ example: 'Sunrise Pet Clinic' })
  name!: string;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_description'),
  })
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example:
      'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
  })
  description?: string | null;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_phone'),
  })
  @ApiPropertyOptional({ type: String, nullable: true, example: '0901234567' })
  phone?: string | null;

  @IsOptional()
  @IsEmail(
    {},
    { message: i18nValidationMessage('errors.clinics.invalid_email') },
  )
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'hello@sunrisepet.example',
  })
  email?: string | null;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_address'),
  })
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '18 Nguyen Hue, District 1',
  })
  address?: string | null;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_city'),
  })
  @ApiPropertyOptional({ type: String, nullable: true, example: 'Hue' })
  city?: string | null;

  @IsOptional()
  @IsNumber(
    {},
    { message: i18nValidationMessage('errors.clinics.invalid_latitude') },
  )
  @Min(-90, {
    message: i18nValidationMessage('errors.clinics.invalid_latitude_range'),
  })
  @Max(90, {
    message: i18nValidationMessage('errors.clinics.invalid_latitude_range'),
  })
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 10.75,
    minimum: -90,
    maximum: 90,
  })
  latitude?: number | null;

  @IsOptional()
  @IsNumber(
    {},
    { message: i18nValidationMessage('errors.clinics.invalid_longitude') },
  )
  @Min(-180, {
    message: i18nValidationMessage('errors.clinics.invalid_longitude_range'),
  })
  @Max(180, {
    message: i18nValidationMessage('errors.clinics.invalid_longitude_range'),
  })
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 106.7,
    minimum: -180,
    maximum: 180,
  })
  longitude?: number | null;

  @IsOptional()
  @IsUrl(
    { require_protocol: true },
    { message: i18nValidationMessage('errors.clinics.invalid_logo_url') },
  )
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  logo_url?: string | null;

  @IsOptional()
  @IsArray({
    message: i18nValidationMessage('errors.clinics.invalid_clinic_admin_ids'),
  })
  @IsUUID('4', {
    each: true,
    message: i18nValidationMessage('errors.clinics.invalid_clinic_admin_ids'),
  })
  @ArrayUnique({
    message: i18nValidationMessage(
      'errors.clinics.duplicate_clinic_admin_ids',
    ),
  })
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'User IDs assigned as administrators of this clinic.',
    example: [
      '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      '7fa85f64-5717-4562-b3fc-2c963f66afa6',
    ],
  })
  clinic_admin_ids?: string[];
}
