import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDiagnosisDto {
  @ApiProperty({ example: 'Dental plaque' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({
    example: 'Mild dental plaque buildup.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ example: 'MILD', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  severity?: string | null;
}
