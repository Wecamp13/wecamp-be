import { ApiProperty } from '@nestjs/swagger';
import type { DashboardResponsePeriod } from './dashboard-query.dto.js';

export class DashboardOverviewCardsDto {
  @ApiProperty({
    type: 'integer',
    description: 'Tổng số lịch hẹn ở mọi trạng thái trong khoảng ngày đã chọn.',
  })
  appointments_total!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện đang ở trạng thái PENDING.',
  })
  appointments_pending!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện đang ở trạng thái CONFIRMED.',
  })
  appointments_confirmed!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện đang ở trạng thái COMPLETED.',
  })
  appointments_completed!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện đang ở trạng thái REJECTED.',
  })
  appointments_rejected!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện đang ở trạng thái CANCELLED.',
  })
  appointments_cancelled!: number;
}

export class DashboardOverviewResponseDto {
  @ApiProperty({ enum: ['7d', '30d', '90d', 'custom'] })
  period!: DashboardResponsePeriod;

  @ApiProperty({
    example: '2026-12-01',
    description: 'Ngày bắt đầu, tính cả ngày này.',
  })
  start_date!: string;

  @ApiProperty({
    example: '2026-12-30',
    description: 'Ngày kết thúc, tính cả ngày này; theo Asia/Ho_Chi_Minh.',
  })
  end_date!: string;

  @ApiProperty({ type: DashboardOverviewCardsDto })
  cards!: DashboardOverviewCardsDto;
}

export class AppointmentStatusCountsDto {
  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện ở trạng thái PENDING.',
  })
  PENDING!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện ở trạng thái CONFIRMED.',
  })
  CONFIRMED!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện ở trạng thái REJECTED.',
  })
  REJECTED!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện ở trạng thái CANCELLED.',
  })
  CANCELLED!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Số lịch hẹn hiện ở trạng thái COMPLETED.',
  })
  COMPLETED!: number;
}

export class AppointmentStatisticsSeriesItemDto {
  @ApiProperty({
    example: '2026-12-01',
    description:
      'Ngày bắt đầu bucket; bucket tuần bắt đầu vào thứ Hai. Bucket đầu tiên của kỳ tuần có thể bắt đầu trước start_date.',
  })
  period_start!: string;

  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ type: AppointmentStatusCountsDto })
  by_status!: AppointmentStatusCountsDto;
}

export class AppointmentStatisticsResponseDto {
  @ApiProperty({
    enum: ['7d', '30d', '90d', 'custom'],
    description:
      'Khoảng ngày lịch được áp dụng cho các số liệu trong response.',
  })
  period!: DashboardResponsePeriod;

  @ApiProperty({
    enum: ['day', 'week'],
    description:
      'Cách nhóm series; bucket tuần bắt đầu thứ Hai theo ngày lịch Việt Nam.',
  })
  group_by!: 'day' | 'week';

  @ApiProperty({
    example: '2026-12-01',
    description: 'Ngày bắt đầu, tính cả ngày này.',
  })
  start_date!: string;

  @ApiProperty({
    example: '2026-12-30',
    description: 'Ngày kết thúc, tính cả ngày này; theo Asia/Ho_Chi_Minh.',
  })
  end_date!: string;

  @ApiProperty({
    type: 'integer',
    description:
      'Tổng số lịch hẹn hiện ở mọi trạng thái trong khoảng ngày đã chọn.',
  })
  total!: number;

  @ApiProperty({ type: AppointmentStatusCountsDto })
  by_status!: AppointmentStatusCountsDto;

  @ApiProperty({ type: [AppointmentStatisticsSeriesItemDto] })
  series!: AppointmentStatisticsSeriesItemDto[];
}

export class DashboardPetSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class DashboardClinicSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class DashboardRecentAppointmentItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'string', format: 'date' })
  appointment_date!: string;

  @ApiProperty({
    enum: ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'],
  })
  status!: string;

  @ApiProperty({ nullable: true })
  service_name!: string | null;

  @ApiProperty({ type: DashboardPetSummaryDto })
  pet!: DashboardPetSummaryDto;

  @ApiProperty({ type: DashboardClinicSummaryDto })
  clinic!: DashboardClinicSummaryDto;

  @ApiProperty({ type: 'string', format: 'date-time' })
  created_at!: string;
}

export class DashboardRecentAppointmentsResponseDto {
  @ApiProperty({ type: [DashboardRecentAppointmentItemDto] })
  items!: DashboardRecentAppointmentItemDto[];
}

export class DashboardRecentMedicalRecordItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  appointment_id!: string;

  @ApiProperty({ format: 'uuid' })
  pet_id!: string;

  @ApiProperty()
  pet_name!: string;

  @ApiProperty({ format: 'uuid' })
  clinic_id!: string;

  @ApiProperty()
  clinic_name!: string;

  @ApiProperty({ type: 'string', format: 'date' })
  appointment_date!: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  examined_at!: string;
}

export class DashboardRecentMedicalRecordsResponseDto {
  @ApiProperty({ type: [DashboardRecentMedicalRecordItemDto] })
  items!: DashboardRecentMedicalRecordItemDto[];
}

export class DashboardPopularServiceItemDto {
  @ApiProperty({ format: 'uuid', nullable: true })
  clinic_service_id!: string | null;

  @ApiProperty({ format: 'uuid' })
  clinic_id!: string;

  @ApiProperty()
  clinic_name!: string;

  @ApiProperty()
  service_name!: string;

  @ApiProperty({ type: 'integer' })
  appointment_count!: number;
}

export class DashboardPopularServicesResponseDto {
  @ApiProperty({ enum: ['7d', '30d', '90d', 'custom'] })
  period!: DashboardResponsePeriod;

  @ApiProperty({ type: 'string', format: 'date' })
  start_date!: string;

  @ApiProperty({ type: 'string', format: 'date' })
  end_date!: string;

  @ApiProperty({ type: [DashboardPopularServiceItemDto] })
  items!: DashboardPopularServiceItemDto[];
}
