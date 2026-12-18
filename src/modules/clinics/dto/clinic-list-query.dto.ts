import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class ClinicListQueryDto extends BaseListDto {
  // Matched with ILIKE '%value%' in ClinicsService, so a partial name is valid.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Sunrise' })
  name?: string;

  // Matched with ILIKE '%value%' in ClinicsService, so a partial city is valid.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Hue' })
  city?: string;
}
