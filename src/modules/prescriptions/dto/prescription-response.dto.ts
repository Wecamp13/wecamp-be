import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import type { PaginationResult } from '../../../common/base/interface/pagination-result.interface.js';

export class PrescriptionItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  prescription_id!: string;

  @ApiProperty({ example: 'Amoxicillin' })
  medication_name!: string;

  @ApiProperty({ example: '250mg' })
  dosage!: string;

  @ApiProperty({ example: 'twice daily' })
  frequency!: string;

  @ApiProperty({ type: 'integer', example: 7 })
  duration_days!: number;

  @ApiProperty({ type: String, nullable: true })
  instructions!: string | null;
}

export class PrescriptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  medical_record_id!: string;

  @ApiProperty({ type: String, nullable: true })
  instructions!: string | null;

  @ApiProperty({ type: String, format: 'date', example: '2026-12-24' })
  issued_at!: string;

  @ApiProperty({ type: [PrescriptionItemDto] })
  items!: PrescriptionItemDto[];
}

class ListMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  total_pages!: number;
}

export class PrescriptionItemListDto implements PaginationResult<PrescriptionItemDto> {
  @ApiProperty({ type: [PrescriptionItemDto] })
  items!: PrescriptionItemDto[];

  @ApiProperty()
  meta!: ListMetaDto;
}

export class PrescriptionResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty()
  data!: PrescriptionDto;
}

export class CreatedPrescriptionResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty()
  data!: PrescriptionDto;
}

export class UpdatedPrescriptionResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty()
  data!: PrescriptionDto;
}

export class PrescriptionItemResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty()
  data!: PrescriptionItemDto;
}

export class CreatedPrescriptionItemResponseDto extends OmitType(
  ApiResponseDto,
  ['data'],
) {
  @ApiProperty()
  data!: PrescriptionItemDto;
}

export class UpdatedPrescriptionItemResponseDto extends OmitType(
  ApiResponseDto,
  ['data'],
) {
  @ApiProperty()
  data!: PrescriptionItemDto;
}

export class PrescriptionItemListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty()
  data!: PrescriptionItemListDto;
}

export class DeletedPrescriptionResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: Object, nullable: true, example: null })
  data!: null;
}
