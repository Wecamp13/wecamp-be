import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  ValidateIf,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export class UpdateClinicDto {
  // Present name must be a non-empty string. @IsOptional would also allow null.
  @ValidateIf((_, value) => value !== undefined)
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_name'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('errors.clinics.invalid_name'),
  })
  @ApiPropertyOptional({ example: 'Sunrise Pet Clinic' })
  name?: string;

  @IsOptional()
  @IsString({
    message: i18nValidationMessage('errors.clinics.invalid_description'),
  })
  @ApiPropertyOptional({ type: String, nullable: true })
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
  @ApiPropertyOptional({ type: String, nullable: true })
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
  @ApiPropertyOptional({ type: Number, nullable: true, example: 10.75 })
  latitude?: number | null;

  @IsOptional()
  @IsNumber(
    {},
    { message: i18nValidationMessage('errors.clinics.invalid_longitude') },
  )
  @ApiPropertyOptional({ type: Number, nullable: true, example: 106.7 })
  longitude?: number | null;

  @IsOptional()
  @IsUrl(
    { require_protocol: true },
    { message: i18nValidationMessage('errors.clinics.invalid_logo_url') },
  )
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  logo_url?: string | null;
}
