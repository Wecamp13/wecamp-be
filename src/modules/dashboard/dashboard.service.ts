import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { applyAppointmentScope } from '../appointments/appointment-scope.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import type {
  AppointmentStatisticsQueryDto,
  DashboardPeriod,
} from './dto/dashboard-query.dto.js';
import type {
  AppointmentStatisticsResponseDto,
  DashboardOverviewResponseDto,
} from './dto/dashboard-response.dto.js';

type Viewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;
type StatusCounts = Record<AppointmentStatusEnum, number>;
type StatusRow = { status: AppointmentStatusEnum; count: string };
type SeriesRow = {
  bucket: string | Date;
  status: AppointmentStatusEnum;
  count: string;
};

const PERIOD_DAYS: Record<DashboardPeriod, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};
const STATUSES = Object.values(AppointmentStatusEnum);

function todayInProjectTimezone(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return date.year + '-' + date.month + '-' + date.day;
}

function addDays(date: string, amount: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + amount));
  return [
    value.getUTCFullYear(),
    String(value.getUTCMonth() + 1).padStart(2, '0'),
    String(value.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

function weekStart(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  return [
    value.getUTCFullYear(),
    String(value.getUTCMonth() + 1).padStart(2, '0'),
    String(value.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

function bucketDate(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return [
    value.getUTCFullYear(),
    String(value.getUTCMonth() + 1).padStart(2, '0'),
    String(value.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

function emptyStatusCounts(): StatusCounts {
  return Object.fromEntries(
    STATUSES.map((status) => [status, 0]),
  ) as StatusCounts;
}

function makeBuckets(
  startDate: string,
  endDate: string,
  groupBy: 'day' | 'week',
): string[] {
  const step = groupBy === 'week' ? 7 : 1;
  const first = groupBy === 'week' ? weekStart(startDate) : startDate;
  const result: string[] = [];
  for (
    let current = first;
    current <= endDate;
    current = addDays(current, step)
  ) {
    result.push(current);
  }
  return result;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
  ) {}

  async appointmentStatistics(
    viewer: Viewer,
    query: AppointmentStatisticsQueryDto,
  ): Promise<AppointmentStatisticsResponseDto> {
    const period = query.period ?? '30d';
    const endDate = todayInProjectTimezone();
    const startDate = addDays(endDate, -(PERIOD_DAYS[period] - 1));
    const groupBy = query.group_by ?? (period === '7d' ? 'day' : 'week');

    const scoped = this.appointments.createQueryBuilder('appointment');
    applyAppointmentScope(scoped, viewer, 'appointment');
    scoped.andWhere(
      'appointment.appointment_date BETWEEN :startDate AND :endDate',
      { startDate, endDate },
    );

    const statusRows = await scoped
      .clone()
      .select('appointment.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('appointment.status')
      .getRawMany<StatusRow>();

    const byStatus = emptyStatusCounts();
    for (const row of statusRows) byStatus[row.status] = Number(row.count);

    const rows = await scoped
      .clone()
      .select(
        'DATE_TRUNC(:groupBy, appointment.appointment_date::timestamp)::date',
        'bucket',
      )
      .addSelect('appointment.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .setParameter('groupBy', groupBy)
      .groupBy('bucket')
      .addGroupBy('appointment.status')
      .orderBy('bucket', 'ASC')
      .getRawMany<SeriesRow>();

    const seriesCounts = new Map<string, StatusCounts>();
    const buckets = makeBuckets(startDate, endDate, groupBy);
    for (const bucket of buckets) seriesCounts.set(bucket, emptyStatusCounts());
    for (const row of rows) {
      const bucket = bucketDate(row.bucket);
      const counts = seriesCounts.get(bucket);
      if (counts) counts[row.status] = Number(row.count);
    }

    const series = buckets.map((period_start) => {
      const by_status = seriesCounts.get(period_start) ?? emptyStatusCounts();
      return {
        period_start,
        total: Object.values(by_status).reduce((sum, count) => sum + count, 0),
        by_status,
      };
    });

    return {
      period,
      group_by: groupBy,
      start_date: startDate,
      end_date: endDate,
      total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
      by_status: byStatus,
      series,
    };
  }

  async overview(
    viewer: Viewer,
    period: DashboardPeriod = '30d',
  ): Promise<DashboardOverviewResponseDto> {
    const stats = await this.appointmentStatistics(viewer, { period });
    return {
      period: stats.period,
      start_date: stats.start_date,
      end_date: stats.end_date,
      cards: {
        appointments_total: stats.total,
        appointments_pending: stats.by_status.PENDING,
        appointments_confirmed: stats.by_status.CONFIRMED,
        appointments_completed: stats.by_status.COMPLETED,
      },
    };
  }
}
