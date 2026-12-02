import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class QueryRoleDto extends BaseListDto {
  @ApiPropertyOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  description?: string;
}
