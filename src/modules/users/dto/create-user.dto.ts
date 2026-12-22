import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import {
  PASSWORD_COMPLEXITY_REGEX,
  PASSWORD_MIN_LENGTH,
} from '../../../common/validation/password-policy.js';

export class CreateUserDto {
  @IsEmail()
  @IsNotEmpty()
  @ApiProperty({ example: 'john.doe@gmail.com' })
  email!: string;

  @IsString({
    message: i18nValidationMessage('validation.users.password'),
  })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: i18nValidationMessage('validation.users.password_min_length'),
  })
  @MaxLength(72)
  @Matches(PASSWORD_COMPLEXITY_REGEX, {
    message: i18nValidationMessage('validation.users.password_complexity'),
  })
  @ApiProperty({ example: 'StrongPassword123!' })
  password!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'John Doe' })
  full_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @ApiPropertyOptional({ example: '0901234567' })
  phone?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'https://example.com/avatar.jpg',
  })
  avatar_url?: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  @ApiProperty({
    description: 'Role IDs taken from GET /api/roles',
    example: [
      '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      '7fa85f64-5717-4562-b3fc-2c963f66afa6',
    ],
    type: [String],
  })
  role_ids!: string[];
}
