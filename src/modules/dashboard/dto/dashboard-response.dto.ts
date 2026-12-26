import { ApiProperty } from '@nestjs/swagger';

export class DashboardOverviewCardsDto {
  @ApiProperty({ type: 'integer' })
  appointments_total!: number;

  @ApiProperty({ type: 'integer' })
  appointments_pending!: number;

  @ApiProperty({ type: 'integer' })
  appointments_confirmed!: number;

  @ApiProperty({ type: 'integer' })
  appointments_completed!: number;
}

export class DashboardOverviewResponseDto {
  @ApiProperty({ enum: ['7d', '30d', '90d'] })
  period!: '7d' | '30d' | '90d';

  @ApiProperty({ example: '2026-12-01' })
  start_date!: string;

  @ApiProperty({ example: '2026-12-30' })
  end_date!: string;

  @ApiProperty({ type: DashboardOverviewCardsDto })
  cards!: DashboardOverviewCardsDto;
}

export class AppointmentStatusCountsDto {
  @ApiProperty({ type: 'integer' })
  PENDING!: number;

  @ApiProperty({ type: 'integer' })
  CONFIRMED!: number;

  @ApiProperty({ type: 'integer' })
  REJECTED!: number;

  @ApiProperty({ type: 'integer' })
  CANCELLED!: number;

  @ApiProperty({ type: 'integer' })
  COMPLETED!: number;
}

export class AppointmentStatisticsSeriesItemDto {
  @ApiProperty({
    example: '2026-12-01',
    description: 'Ngày bắt đầu bucket; bucket tuần bắt đầu vào thứ Hai.',
  })
  period_start!: string;

  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ type: AppointmentStatusCountsDto })
  by_status!: AppointmentStatusCountsDto;
}

export class AppointmentStatisticsResponseDto {
  @ApiProperty({ enum: ['7d', '30d', '90d'] })
  period!: '7d' | '30d' | '90d';

  @ApiProperty({ enum: ['day', 'week'] })
  group_by!: 'day' | 'week';

  @ApiProperty({ example: '2026-12-01' })
  start_date!: string;

  @ApiProperty({ example: '2026-12-30' })
  end_date!: string;

  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ type: AppointmentStatusCountsDto })
  by_status!: AppointmentStatusCountsDto;

  @ApiProperty({ type: [AppointmentStatisticsSeriesItemDto] })
  series!: AppointmentStatisticsSeriesItemDto[];
}
