import { ApiProperty, OmitType, PickType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import { QueryVaccinationDto } from './query-vaccination.dto.js';
import { VaccinationListItemDto } from './vaccination-list-item.dto.js';

export class QueryVaccinationDetailsDto extends PickType(QueryVaccinationDto, [
  'scope',
]) {}

export class VaccinationDetailsDto extends VaccinationListItemDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  medical_record_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) batch_number!: string | null;
  @ApiProperty({ type: String, nullable: true }) notes!: string | null;
  @ApiProperty() created_at!: Date;
  @ApiProperty() updated_at!: Date;
  @ApiProperty({ description: 'Có quyền sửa trong phạm vi đang xem.' })
  can_edit!: boolean;
  @ApiProperty({ description: 'Có quyền xóa trong phạm vi đang xem.' })
  can_delete!: boolean;
}

export class VaccinationDetailsResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: VaccinationDetailsDto }) data!: VaccinationDetailsDto;
}
