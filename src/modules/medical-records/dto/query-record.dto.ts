import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class QueryRecordDto extends BaseListDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  pet_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  clinic_id?: string;
}
