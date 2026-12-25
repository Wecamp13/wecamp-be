import { PartialType } from '@nestjs/swagger';
import { CreateDiagnosisDto } from './create-diagnosis.dto.js';

export class UpdateDiagnosisDto extends PartialType(CreateDiagnosisDto, {
  skipNullProperties: false,
}) {}
