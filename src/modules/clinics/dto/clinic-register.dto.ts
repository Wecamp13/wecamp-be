import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class ClinicRegisterDto {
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

  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_phone'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_phone'),
  })
  @Matches(/^\d{10,12}$/, {
    message: i18nValidationMessage('errors.clinics.invalid_phone_format'),
  })
  @ApiProperty({ type: String, example: '0901234567', minLength: 10, maxLength: 12 })
  phone!: string;

  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_email'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_email'),
  })
  @IsEmail(
    {},
    { message: i18nValidationMessage('errors.clinics.invalid_email') },
  )
  @ApiProperty({ type: String, example: 'hello@sunrisepet.example', format: 'email' })
  email!: string;

  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_address'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_address'),
  })
  @ApiProperty({
    type: String,
    example: '18 Nguyen Hue, District 1',
  })
  address!: string;

  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_city'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_city'),
  })
  @ApiProperty({ type: String, example: 'Hue' })
  city!: string;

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
  @ApiProperty({
    type: Number,
    example: 10.75,
    minimum: -90,
    maximum: 90,
  })
  latitude!: number;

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
  @ApiProperty({
    type: Number,
    example: 106.7,
    minimum: -180,
    maximum: 180,
  })
  longitude!: number;

  @IsOptional()
  @IsUrl(
    { require_protocol: true },
    { message: i18nValidationMessage('errors.clinics.invalid_logo_url') },
  )
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  logo_url?: string | null;
}
