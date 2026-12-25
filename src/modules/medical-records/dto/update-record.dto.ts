import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateRecordDto } from './create-record.dto.js';

// Diagnostics are created through their own endpoint and are not editable here.
export class UpdateRecordDto extends PartialType(
  OmitType(CreateRecordDto, ['diagnoses'] as const),
  { skipNullProperties: false },
) {}
