import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export type DashboardPeriod = '7d' | '30d' | '90d';

const PERIODS: DashboardPeriod[] = ['7d', '30d', '90d'];
const GROUPS = ['day', 'week'] as const;

export class DashboardOverviewQueryDto {
  @ApiPropertyOptional({ enum: PERIODS, default: '30d' })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.period') })
  @IsIn(PERIODS, {
    message: i18nValidationMessage('validation.dashboard.period'),
  })
  period: DashboardPeriod = '30d';
}

export class AppointmentStatisticsQueryDto extends DashboardOverviewQueryDto {
  @ApiPropertyOptional({ enum: GROUPS })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.group_by') })
  @IsIn(GROUPS, {
    message: i18nValidationMessage('validation.dashboard.group_by'),
  })
  group_by?: 'day' | 'week';
}
