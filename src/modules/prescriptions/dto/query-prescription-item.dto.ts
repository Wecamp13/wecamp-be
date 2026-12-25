import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Max, Min } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const PRESCRIPTION_ITEM_SORT_FIELDS = [
  'medication_name',
  'dosage',
  'frequency',
  'duration_days',
] as const;
export type PrescriptionItemSortField =
  (typeof PRESCRIPTION_ITEM_SORT_FIELDS)[number];

const SORT_ORDERS = ['ASC', 'DESC'] as const;

const SORT_FIELD_VALUES = {
  values: PRESCRIPTION_ITEM_SORT_FIELDS.join(', '),
};
const SORT_ORDER_VALUES = { values: SORT_ORDERS.join(', ') };

export class QueryPrescriptionItemDto extends BaseListDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsInt({ message: i18nValidationMessage('validation.prescriptions.page') })
  @Min(1, { message: i18nValidationMessage('validation.prescriptions.page') })
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 100), {
    message: i18nValidationMessage('validation.prescriptions.page'),
  })
  override page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsInt({ message: i18nValidationMessage('validation.prescriptions.limit') })
  @Min(1, { message: i18nValidationMessage('validation.prescriptions.limit') })
  @Max(100, {
    message: i18nValidationMessage('validation.prescriptions.limit'),
  })
  override limit = 10;

  @ApiPropertyOptional({
    enum: PRESCRIPTION_ITEM_SORT_FIELDS,
    default: 'medication_name',
  })
  @IsString({
    message: i18nValidationMessage(
      'validation.prescriptions.sort_by',
      SORT_FIELD_VALUES,
    ),
  })
  @IsIn(PRESCRIPTION_ITEM_SORT_FIELDS, {
    message: i18nValidationMessage(
      'validation.prescriptions.sort_by',
      SORT_FIELD_VALUES,
    ),
  })
  override sort_by: PrescriptionItemSortField = 'medication_name';

  @ApiPropertyOptional({ enum: SORT_ORDERS, default: 'ASC' })
  @IsString({
    message: i18nValidationMessage(
      'validation.prescriptions.sort_order',
      SORT_ORDER_VALUES,
    ),
  })
  @IsIn(SORT_ORDERS, {
    message: i18nValidationMessage(
      'validation.prescriptions.sort_order',
      SORT_ORDER_VALUES,
    ),
  })
  override sort_order: 'ASC' | 'DESC' = 'ASC';
}
