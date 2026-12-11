import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ChangePasswordProfile {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '123' })
  old_password: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '1234' })
  new_password: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '1234' })
  confirm_password: string;
}
