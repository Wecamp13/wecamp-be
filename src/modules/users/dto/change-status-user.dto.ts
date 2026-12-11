import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ChangeStatusDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: true })
  is_active!: boolean;
}
