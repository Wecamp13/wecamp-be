import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  @IsNotEmpty()
  @ApiProperty({ example: 'john.doe@gmail.com' })
  email!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(72)
  @ApiProperty({ example: 'StrongPassword123!' })
  password!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'John Doe' })
  full_name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @ApiProperty({ example: '0901234567' })
  phone!: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'https://example.com/avatar.jpg',
  })
  avatar_url?: string;

  @IsUUID()
  @ApiProperty({
    example: '',
  })
  role_id!: string;
}
