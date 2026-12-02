import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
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
