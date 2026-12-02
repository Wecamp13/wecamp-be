import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class UpdateRoleDto {
  @IsString()
  @ApiPropertyOptional({ example: 'The partner hotels of our website' })
  description!: string;
}
