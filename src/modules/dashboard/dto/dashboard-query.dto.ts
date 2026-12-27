import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export type DashboardPeriod = '7d' | '30d' | '90d';

const PERIODS: DashboardPeriod[] = ['7d', '30d', '90d'];
const GROUPS = ['day', 'week'] as const;

export class DashboardOverviewQueryDto {
  @ApiPropertyOptional({
    enum: PERIODS,
    default: '30d',
    description:
      'Số ngày lịch liên tiếp tính đến hôm nay theo Asia/Ho_Chi_Minh; cả ngày bắt đầu và ngày kết thúc đều được tính.',
  })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.period') })
  @IsIn(PERIODS, {
    message: i18nValidationMessage('validation.dashboard.period'),
  })
  period: DashboardPeriod = '30d';
}

export class AppointmentStatisticsQueryDto extends DashboardOverviewQueryDto {
  @ApiPropertyOptional({
    enum: GROUPS,
    description:
      'Nếu bỏ trống, 7d nhóm theo ngày; 30d và 90d nhóm theo tuần bắt đầu thứ Hai.',
  })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.group_by') })
  @IsIn(GROUPS, {
    message: i18nValidationMessage('validation.dashboard.group_by'),
  })
  group_by?: 'day' | 'week';
}

/**
 * Popular-services uses the same calendar window as appointment statistics.
 * The result count is intentionally fixed to a small dashboard list.
 */
export class DashboardPopularServicesQueryDto extends DashboardOverviewQueryDto {}
