import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { applyAppointmentScope } from '../appointments/appointment-scope.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import { MedicalRecordsService } from '../medical-records/medical-records.service.js';
import type { MedicalRecordViewer } from '../medical-records/medical-records.service.js';
import type {
  AppointmentStatisticsQueryDto,
  DashboardOverviewQueryDto,
  DashboardPeriod,
  DashboardResponsePeriod,
} from './dto/dashboard-query.dto.js';
import type {
  AppointmentStatisticsResponseDto,
  DashboardPopularServicesResponseDto,
  DashboardRecentAppointmentsResponseDto,
  DashboardRecentMedicalRecordsResponseDto,
  DashboardOverviewResponseDto,
} from './dto/dashboard-response.dto.js';

type Viewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;
type StatusCounts = Record<AppointmentStatusEnum, number>;
type StatusRow = { status: AppointmentStatusEnum; count: string };
type SeriesRow = {
  bucket: string;
  status: AppointmentStatusEnum;
  count: string;
};
type RecentAppointmentRow = AppointmentEntity & {
  pet: { id: string; name: string };
  clinic: { id: string; name: string };
  clinic_service: { name: string } | null;
};
type PopularServiceRow = {
  clinic_service_id: string | null;
  clinic_id: string;
  clinic_name: string;
  service_name: string;
  appointment_count: string;
};

const PERIOD_DAYS: Record<DashboardPeriod, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};
const STATUSES = Object.values(AppointmentStatusEnum);
const RECENT_ITEMS_LIMIT = 5;
const POPULAR_SERVICE_STATUSES = [
  AppointmentStatusEnum.PENDING,
  AppointmentStatusEnum.CONFIRMED,
  AppointmentStatusEnum.COMPLETED,
];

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

function resolveDateWindow(query: DashboardOverviewQueryDto): {
  period: DashboardResponsePeriod;
  startDate: string;
  endDate: string;
  dayCount: number;
} {
  if (query.from_date && query.to_date) {
    const start = new Date(`${query.from_date}T00:00:00.000Z`);
    const end = new Date(`${query.to_date}T00:00:00.000Z`);
    const dayCount = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
    return {
      period: 'custom',
      startDate: query.from_date,
      endDate: query.to_date,
      dayCount,
    };
  }

  const period = query.period ?? '30d';
  const endDate = todayInProjectTimezone();
  const dayCount = PERIOD_DAYS[period];
  return {
    period,
    startDate: addDays(endDate, -(dayCount - 1)),
    endDate,
    dayCount,
  };
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
    private readonly medicalRecords: MedicalRecordsService,
  ) {}

  async appointmentStatistics(
    viewer: Viewer,
    query: AppointmentStatisticsQueryDto,
  ): Promise<AppointmentStatisticsResponseDto> {
    const { period, startDate, endDate, dayCount } = resolveDateWindow(query);
    const defaultGroupBy =
      period === '7d' || (period === 'custom' && dayCount <= 14)
        ? 'day'
        : 'week';
    const groupBy = query.group_by ?? defaultGroupBy;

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
        "TO_CHAR(DATE_TRUNC(:groupBy, appointment.appointment_date::timestamp)::date, 'YYYY-MM-DD')",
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
    query: DashboardOverviewQueryDto,
  ): Promise<DashboardOverviewResponseDto> {
    const stats = await this.appointmentStatistics(viewer, query);
    return {
      period: stats.period,
      start_date: stats.start_date,
      end_date: stats.end_date,
      cards: {
        appointments_total: stats.total,
        appointments_pending: stats.by_status.PENDING,
        appointments_confirmed: stats.by_status.CONFIRMED,
        appointments_completed: stats.by_status.COMPLETED,
        appointments_rejected: stats.by_status.REJECTED,
        appointments_cancelled: stats.by_status.CANCELLED,
      },
    };
  }

  async recentAppointments(
    viewer: Viewer,
  ): Promise<DashboardRecentAppointmentsResponseDto> {
    const query = this.appointments.createQueryBuilder('appointment');
    applyAppointmentScope(query, viewer, 'appointment');

    const rows = (await query
      .withDeleted()
      .leftJoinAndSelect('appointment.pet', 'pet')
      .leftJoinAndSelect('appointment.clinic', 'clinic')
      .leftJoinAndSelect('appointment.clinic_service', 'clinic_service')
      .orderBy('appointment.created_at', 'DESC')
      .addOrderBy('appointment.id', 'DESC')
      .take(RECENT_ITEMS_LIMIT)
      .getMany()) as RecentAppointmentRow[];

    return {
      items: rows.map((appointment) => ({
        id: appointment.id,
        appointment_date: appointment.appointment_date,
        status: appointment.status,
        service_name:
          appointment.service_name_snapshot ??
          appointment.clinic_service?.name ??
          null,
        pet: { id: appointment.pet.id, name: appointment.pet.name },
        clinic: { id: appointment.clinic.id, name: appointment.clinic.name },
        created_at: appointment.created_at.toISOString(),
      })),
    };
  }

  async recentMedicalRecords(
    viewer: MedicalRecordViewer,
  ): Promise<DashboardRecentMedicalRecordsResponseDto> {
    const records = await this.medicalRecords.recentForDashboard(
      viewer,
      RECENT_ITEMS_LIMIT,
    );

    return {
      items: records.map((record) => ({
        ...record,
        examined_at: record.examined_at.toISOString(),
      })),
    };
  }

  async popularServices(
    viewer: Viewer,
    rangeQuery: AppointmentStatisticsQueryDto,
  ): Promise<DashboardPopularServicesResponseDto> {
    const { period, startDate, endDate } = resolveDateWindow(rangeQuery);
    const serviceNameSql =
      "COALESCE(NULLIF(BTRIM(appointment.service_name_snapshot), ''), NULLIF(BTRIM(clinic_service.name), ''))";
    const serviceKeySql = `COALESCE(appointment.clinic_service_id::text, appointment.clinic_id::text || ':' || LOWER(BTRIM(${serviceNameSql})))`;

    const query = this.appointments.createQueryBuilder('appointment');
    applyAppointmentScope(query, viewer, 'appointment');

    const rows = await query
      .leftJoin('appointment.clinic', 'clinic')
      .leftJoin('appointment.clinic_service', 'clinic_service')
      .andWhere('appointment.appointment_date BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      })
      .andWhere('appointment.status IN (:...popularStatuses)', {
        popularStatuses: POPULAR_SERVICE_STATUSES,
      })
      .andWhere(`${serviceNameSql} IS NOT NULL`)
      .select(serviceKeySql, 'service_key')
      .addSelect('MAX(appointment.clinic_service_id::text)', 'clinic_service_id')
      .addSelect('appointment.clinic_id', 'clinic_id')
      .addSelect('clinic.name', 'clinic_name')
      .addSelect(`MAX(${serviceNameSql})`, 'service_name')
      .addSelect('COUNT(appointment.id)', 'appointment_count')
      .groupBy('service_key')
      .addGroupBy('appointment.clinic_id')
      .addGroupBy('clinic.name')
      .orderBy('appointment_count', 'DESC')
      .addOrderBy('service_name', 'ASC')
      .addOrderBy('clinic_id', 'ASC')
      .addOrderBy('clinic_service_id', 'ASC')
      .take(RECENT_ITEMS_LIMIT)
      .getRawMany<PopularServiceRow>();

    return {
      period,
      start_date: startDate,
      end_date: endDate,
      items: rows.map((row) => ({
        clinic_service_id: row.clinic_service_id,
        clinic_id: row.clinic_id,
        clinic_name: row.clinic_name,
        service_name: row.service_name,
        appointment_count: Number(row.appointment_count),
      })),
    };
  }
}
