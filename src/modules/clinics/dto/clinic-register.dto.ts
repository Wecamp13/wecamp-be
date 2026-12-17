import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';

export class ClinicRegisterDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Sunrise Pet Clinic' })
  name!: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example:
      'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
  })
  description?: string | null;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: String, nullable: true, example: '0901234567' })
  phone?: string | null;

  @IsOptional()
  @IsEmail()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'hello@sunrisepet.example',
  })
  email?: string | null;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '18 Nguyen Hue, District 1',
  })
  address?: string | null;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: String, nullable: true, example: 'Hue' })
  city?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 10.75,
    minimum: -90,
    maximum: 90,
  })
  latitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 106.7,
    minimum: -180,
    maximum: 180,
  })
  longitude?: number | null;

  @IsOptional()
  @IsUrl()
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  logo_url?: string | null;
}
