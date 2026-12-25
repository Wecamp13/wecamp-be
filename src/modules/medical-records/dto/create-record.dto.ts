import { Type } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CreateDiagnosisDto } from '../../diagnoses/dto/create-diagnosis.dto.js';

export class CreateRecordDto {
  @ApiProperty({ example: 'Routine check-up. Mild dental plaque.' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(5000)
  examination_notes!: string;

  @ApiPropertyOptional({
    example: 'Dental cleaning recommended.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  treatment_notes?: string | null;

  @ApiPropertyOptional({ type: [CreateDiagnosisDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateDiagnosisDto)
  diagnoses?: CreateDiagnosisDto[];
}
