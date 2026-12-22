import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ApiResponseDto } from '../../../common/base/dto/api-response.dto.js';
import type { PaginationResult } from '../../../common/base/interface/pagination-result.interface.js';
import { AppointmentStatusEnum } from '../enums/appointment-status.enum.js';
import { APPOINTMENT_DATE_EXAMPLE } from './create-appointment.dto.js';

class AppointmentRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class AppointmentPetDto extends AppointmentRefDto {
  @ApiProperty({ example: 'Dog' })
  species!: string;
}

class AppointmentUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  full_name!: string;
}

// The standard appointment object returned by every appointment endpoint.
export class AppointmentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: AppointmentStatusEnum })
  status!: AppointmentStatusEnum;

  @ApiProperty({
    type: String,
    format: 'date',
    example: APPOINTMENT_DATE_EXAMPLE,
  })
  appointment_date!: string;

  @ApiProperty({ type: String, nullable: true })
  symptoms!: string | null;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'General Check-up' })
  service_name_snapshot!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 200000 })
  service_price_snapshot!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 30 })
  service_duration_snapshot!: number | null;

  @ApiProperty({ type: String, nullable: true })
  rejection_reason!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancellation_reason!: string | null;

  @ApiProperty({ type: Date, nullable: true })
  reviewed_at!: Date | null;

  @ApiProperty()
  created_at!: Date;

  @ApiProperty()
  updated_at!: Date;

  @ApiProperty({ type: AppointmentPetDto })
  pet!: AppointmentPetDto;

  @ApiProperty({ type: AppointmentRefDto })
  clinic!: AppointmentRefDto;

  @ApiProperty({ type: AppointmentRefDto, nullable: true })
  clinic_service!: AppointmentRefDto | null;

  @ApiProperty({ type: AppointmentUserDto })
  requested_by!: AppointmentUserDto;

  @ApiProperty({ type: AppointmentUserDto, nullable: true })
  reviewed_by!: AppointmentUserDto | null;
}

export class CreatedAppointmentResponseDto extends OmitType(ApiResponseDto, [
  'code',
  'data',
]) {
  @ApiProperty({ example: 201 })
  code!: number;

  @ApiProperty({ type: AppointmentDto })
  data!: AppointmentDto;
}

export class AppointmentResponseDto extends OmitType(ApiResponseDto, ['data']) {
  @ApiProperty({ type: AppointmentDto })
  data!: AppointmentDto;
}

class AppointmentListMetaDto {
  @ApiProperty({ example: 25 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 3 })
  total_pages!: number;
}

export class AppointmentListDto implements PaginationResult<AppointmentDto> {
  @ApiProperty({ type: [AppointmentDto] })
  items!: AppointmentDto[];

  @ApiProperty({ type: AppointmentListMetaDto })
  meta!: AppointmentListMetaDto;
}

export class AppointmentListResponseDto extends OmitType(ApiResponseDto, [
  'data',
]) {
  @ApiProperty({ type: AppointmentListDto })
  data!: AppointmentListDto;
}

// One status change of an appointment; old_status is null on the first row (null -> PENDING).
export class AppointmentStatusHistoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: AppointmentStatusEnum, nullable: true })
  old_status!: AppointmentStatusEnum | null;

  @ApiProperty({ enum: AppointmentStatusEnum })
  new_status!: AppointmentStatusEnum;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: AppointmentUserDto })
  changed_by!: AppointmentUserDto;

  @ApiProperty()
  created_at!: Date;
}

export class AppointmentStatusHistoryResponseDto extends OmitType(
  ApiResponseDto,
  ['data'],
) {
  @ApiProperty({ type: [AppointmentStatusHistoryDto] })
  data!: AppointmentStatusHistoryDto[];
}
