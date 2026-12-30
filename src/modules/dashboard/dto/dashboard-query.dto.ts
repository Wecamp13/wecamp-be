import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';

export type DashboardPeriod = '7d' | '30d' | '90d';
export type DashboardResponsePeriod = DashboardPeriod | 'custom';

const PERIODS: DashboardPeriod[] = ['7d', '30d', '90d'];
const GROUPS = ['day', 'week'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CUSTOM_RANGE_DAYS = 90;

type DateRangeQuery = {
  period?: DashboardPeriod;
  from_date?: string;
  to_date?: string;
};

@ValidatorConstraint({ name: 'dashboardDateRange', async: false })
class DashboardDateRangeConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const query = args.object as DateRangeQuery;
    const { from_date, to_date, period } = query;
    if (from_date === undefined && to_date === undefined) return true;
    if (period !== undefined || !from_date || !to_date) return false;

    const from = new Date(`${from_date}T00:00:00.000Z`);
    const to = new Date(`${to_date}T00:00:00.000Z`);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from.toISOString().slice(0, 10) !== from_date ||
      to.toISOString().slice(0, 10) !== to_date ||
      from > to
    ) {
      return false;
    }

    const inclusiveDays = Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1;
    return inclusiveDays <= MAX_CUSTOM_RANGE_DAYS;
  }
}

export class DashboardOverviewQueryDto {
  @ApiPropertyOptional({
    enum: PERIODS,
    default: '30d',
    description: 'Chọn 7d, 30d hoặc 90d; không gửi cùng from_date/to_date.',
  })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.period') })
  @IsIn(PERIODS, {
    message: i18nValidationMessage('validation.dashboard.period'),
  })
  period?: DashboardPeriod;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Ngày đầu kỳ tùy chỉnh, inclusive; phải gửi cùng to_date.',
  })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.date_format') })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: i18nValidationMessage('validation.dashboard.date_format'),
  })
  @Validate(DashboardDateRangeConstraint, {
    message: i18nValidationMessage('validation.dashboard.date_range'),
  })
  from_date?: string;

  @ApiPropertyOptional({
    example: '2026-12-29',
    description: 'Ngày cuối kỳ tùy chỉnh, inclusive; phải gửi cùng from_date.',
  })
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.dashboard.date_format') })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: i18nValidationMessage('validation.dashboard.date_format'),
  })
  @Validate(DashboardDateRangeConstraint, {
    message: i18nValidationMessage('validation.dashboard.date_range'),
  })
  to_date?: string;
}

export class AppointmentStatisticsQueryDto extends DashboardOverviewQueryDto {
  @ApiPropertyOptional({
    enum: GROUPS,
    description:
      'Nếu bỏ trống, 7d và khoảng custom tối đa 14 ngày nhóm theo ngày; 30d, 90d và khoảng custom dài hơn nhóm theo tuần bắt đầu thứ Hai. Giá trị gửi rõ sẽ ghi đè cách nhóm mặc định.',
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
