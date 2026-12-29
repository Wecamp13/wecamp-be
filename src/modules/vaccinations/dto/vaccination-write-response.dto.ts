import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import { VaccinationDetailsDto } from './vaccination-details.dto.js';

export class VaccinationWriteDto extends OmitType(VaccinationDetailsDto, [
  'pet',
  'recorded_by_clinic',
  'can_edit',
  'can_delete',
]) {
  @ApiProperty({ format: 'uuid' }) pet_id!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  recorded_by_clinic_id!: string | null;
}

export class VaccinationWriteResponseDto extends OmitType(ApiResponseDto, [
  'data',
  'code',
]) {
  @ApiProperty({ example: 201 }) code!: number;
  @ApiProperty({ type: VaccinationWriteDto }) data!: VaccinationWriteDto;
}

export class UpdatedVaccinationResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: VaccinationWriteDto }) data!: VaccinationWriteDto;
}
