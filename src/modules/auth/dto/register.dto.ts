import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { RoleEnum } from '../../../common/enums/roles.enum.js';

export class RegisterDto {
  @IsString()
  @IsEmail()
  @MaxLength(255)
  @ApiProperty({ example: 'customer@example.com' })
  email!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(72)
  @ApiProperty({ example: 'StrongPassword123!' })
  password!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(72)
  @ApiProperty({ example: 'StrongPassword123!' })
  confirm_password!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'John Doe' })
  full_name!: string;

  // Nullable on the entity, so the API does not require it.
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @ApiProperty({ example: '0901234567', required: false })
  phone?: string;

  @IsEnum(RoleEnum)
  @ApiProperty({ enum: RoleEnum, example: RoleEnum.CUSTOMER })
  role!: RoleEnum;
}
