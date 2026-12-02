import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { RoleEnum } from '../../../common/enums/roles.enum.js';

export class QueryUserDto extends BaseListDto {
  // Matched with ILIKE '%value%' in UsersService, so a partial address is valid.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'gmail' })
  email?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  full_name?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  phone?: string;

  @IsOptional()
  @IsEnum(RoleEnum)
  @ApiPropertyOptional({ enum: RoleEnum })
  role?: RoleEnum;
}
