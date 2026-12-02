import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'The partner hotels of our website' })
  description?: string;
}
