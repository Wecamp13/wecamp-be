import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class ClinicListPublicDto extends BaseListDto {
  @ApiPropertyOptional({
    example: 'Sunrise',
    description: 'Search by clinic name.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  clinic_name?: string;

  @ApiPropertyOptional({
    example: 'Vaccination',
    description: 'Search by clinic service name.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  service_name?: string;

  @ApiPropertyOptional({
    example: 'Ho Chi Minh',
    description: 'Filter clinics by city.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({
    example: 100000,
    description: 'Minimum service price.',
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_price?: number;

  @ApiPropertyOptional({
    example: 500000,
    description: 'Maximum service price.',
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  max_price?: number;
}
