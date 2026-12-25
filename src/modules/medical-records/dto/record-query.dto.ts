import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class RecordQueryDto extends BaseListDto {
  @ApiPropertyOptional({ example: '' })
  @IsOptional()
  @IsUUID()
  pet_id?: string;

  @ApiPropertyOptional({ example: '' })
  @IsOptional()
  @IsUUID()
  clinic_id?: string;
}
