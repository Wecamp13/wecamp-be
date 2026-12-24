import { Type } from 'class-transformer';
import {
  IsInt,
  Min,
  Max,
  IsUUID,
  IsString,
  MaxLength,
  Matches,
  IsOptional,
} from 'class-validator';
import { PartialType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Convert pagination values from URL strings to numbers before checking their limits.
export class RecordQueryDto {
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit =
    20;
  @ApiPropertyOptional() @IsOptional() @IsUUID() pet_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() clinic_id?: string;
}
// Every new record needs findings. Treatment can be added later.
export class CreateRecordDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(5000) findings!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  treatment?: string | null;
}
// PATCH allows omitted fields. Findings cannot be cleared with null.
export class EditRecordDto extends PartialType(CreateRecordDto, {
  skipNullProperties: false,
}) {}
// A diagnosis needs a nonblank name. Notes are optional.
export class CreateDiagnosisDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}
// A partial edit can change the name, clear the notes, or do both.
export class EditDiagnosisDto extends PartialType(CreateDiagnosisDto, {
  skipNullProperties: false,
}) {}
