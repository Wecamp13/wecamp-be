import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { RoleEnum } from '../../../common/enums/roles.enum.js';

export class QueryUserDto extends BaseListDto {
  @IsOptional()
  @IsEmail()
  @ApiPropertyOptional()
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
