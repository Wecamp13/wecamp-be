import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import type { PaginationResult } from '../../../common/base/interface/pagination-result.interface.js';
import { VaccinationSource } from '../enums/vaccination-source.enum.js';

class ClinicSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}
class PetSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() species!: string;
  @ApiProperty({ type: String, nullable: true }) avatar_url!: string | null;
}
export class VaccinationHistoryItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() vaccine_name!: string;
  @ApiProperty({ format: 'date' }) administered_at!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) next_due_at!:
    string | null;
  @ApiProperty({ enum: VaccinationSource }) source!: VaccinationSource;
  @ApiProperty({ type: String, nullable: true }) administering_clinic_name!:
    string | null;
  @ApiProperty({ type: ClinicSummaryDto, nullable: true })
  recorded_by_clinic!: ClinicSummaryDto | null;
}
export class VaccinationListItemDto extends VaccinationHistoryItemDto {
  @ApiProperty() pet!: PetSummaryDto;
}
class ListMetaDto {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() total_pages!: number;
}
export class VaccinationListDto implements PaginationResult<VaccinationListItemDto> {
  @ApiProperty({ type: [VaccinationListItemDto] })
  items!: VaccinationListItemDto[];
  @ApiProperty() meta!: ListMetaDto;
}
export class VaccinationListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty() data!: VaccinationListDto;
}

export class PetVaccinationHistoryDto implements PaginationResult<VaccinationHistoryItemDto> {
  @ApiProperty() pet!: PetSummaryDto;
  @ApiProperty({ type: [VaccinationHistoryItemDto] })
  items!: VaccinationHistoryItemDto[];
  @ApiProperty() meta!: ListMetaDto;
}

export class PetVaccinationHistoryResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty() data!: PetVaccinationHistoryDto;
}
