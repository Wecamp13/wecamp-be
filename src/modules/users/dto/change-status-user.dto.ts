import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty } from 'class-validator';

export class ChangeStatusDto {
  @IsBoolean()
  @IsNotEmpty()
  @ApiProperty({ example: true })
  is_active!: boolean;
}
