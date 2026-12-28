import { DataSource, SelectQueryBuilder } from 'typeorm';
import type { ObjectLiteral } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { UserTokenEntity } from '../auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../auth/entities/oauth-account.entity.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from '../appointments/entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { DashboardService } from './dashboard.service.js';

const USER_ID = '0c442ae0-e111-44aa-baa2-428aeb77409a';
const recentForDashboard = vi.fn().mockResolvedValue([]);

describe('DashboardService appointment statistics', () => {
  let service: DashboardService;

  beforeAll(async () => {
    const dataSource = new DataSource({
      type: 'postgres',
      entities: [
        AppointmentEntity,
        AppointmentStatusHistoryEntity,
        ClinicAdminEntity,
        ClinicEntity,
        ClinicServiceEntity,
        OAuthAccountEntity,
        PetEntity,
        RoleEntity,
        UserEntity,
        UserTokenEntity,
      ],
    });
    await (
      dataSource as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    service = new DashboardService(
      dataSource.getRepository(AppointmentEntity),
      { recentForDashboard } as never,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns status totals and zero-filled daily buckets in the customer scope', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

    const responses = [
      [
        { status: AppointmentStatusEnum.PENDING, count: '2' },
        { status: AppointmentStatusEnum.CONFIRMED, count: '1' },
      ],
      [
        {
          bucket: '2026-12-20',
          status: AppointmentStatusEnum.PENDING,
          count: '2',
        },
        {
          bucket: '2026-12-22',
          status: AppointmentStatusEnum.CONFIRMED,
          count: '1',
        },
      ],
    ];
    const queries: { sql: string; params: unknown[] }[] = [];
    let call = 0;

    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        const [sql, params] = this.getQueryAndParameters();
        queries.push({ sql, params });
        return Promise.resolve(responses[call++] as ObjectLiteral[]);
      },
    );

    const result = await service.appointmentStatistics(
      { sub: USER_ID, roles: [RoleEnum.CUSTOMER] },
      { period: '7d' },
    );

    expect(result.start_date).toBe('2026-12-20');
    expect(result.end_date).toBe('2026-12-26');
    expect(result.group_by).toBe('day');
    expect(result.total).toBe(3);
    expect(result.by_status.PENDING).toBe(2);
    expect(result.by_status.CONFIRMED).toBe(1);
    expect(result.by_status.REJECTED).toBe(0);
    expect(result.series).toHaveLength(7);
    expect(result.series[0]).toMatchObject({
      period_start: '2026-12-20',
      total: 2,
      by_status: { PENDING: 2 },
    });
    expect(result.series[1]).toMatchObject({
      period_start: '2026-12-21',
      total: 0,
    });
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query.sql).toContain('"appointment"."requested_by" =');
      expect(query.sql).toContain('"appointment"."appointment_date" BETWEEN');
      expect(query.params).toContain(USER_ID);
      expect(query.params).toContain('2026-12-20');
      expect(query.params).toContain('2026-12-26');
    }
  });

  it('defaults longer periods to weekly buckets and returns empty totals for ADMIN', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

    const result = await service.appointmentStatistics(
      { sub: USER_ID, roles: [RoleEnum.ADMIN] },
      { period: '30d' },
    );

    expect(result.period).toBe('30d');
    expect(result.start_date).toBe('2026-11-27');
    expect(result.group_by).toBe('week');
    expect(result.total).toBe(0);
    expect(result.series).toHaveLength(5);
    expect(result.series.every((bucket) => bucket.total === 0)).toBe(true);
  });

  it('applies the assigned-clinic scope to both aggregate queries', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

    const queries: { sql: string; params: unknown[] }[] = [];
    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        const [sql, params] = this.getQueryAndParameters();
        queries.push({ sql, params });
        return Promise.resolve([]);
      },
    );

    await service.appointmentStatistics(
      { sub: USER_ID, roles: [RoleEnum.CLINIC_ADMIN] },
      { period: '7d' },
    );

    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query.sql).toContain('scope_clinic_admin');
      expect(query.params).toContain(USER_ID);
      expect(query.sql).toContain('appointment_date" BETWEEN');
    }
  });

  it('keeps all five status counts and honors an explicit daily grouping', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

    const responses = [
      [
        { status: AppointmentStatusEnum.PENDING, count: '2' },
        { status: AppointmentStatusEnum.CONFIRMED, count: '3' },
        { status: AppointmentStatusEnum.REJECTED, count: '4' },
        { status: AppointmentStatusEnum.CANCELLED, count: '5' },
        { status: AppointmentStatusEnum.COMPLETED, count: '6' },
      ],
      [
        {
          bucket: '2026-11-27',
          status: AppointmentStatusEnum.PENDING,
          count: '2',
        },
        {
          bucket: '2026-12-26',
          status: AppointmentStatusEnum.COMPLETED,
          count: '6',
        },
      ],
    ];
    let call = 0;
    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
      () => Promise.resolve(responses[call++] as ObjectLiteral[]),
    );

    const result = await service.appointmentStatistics(
      { sub: USER_ID, roles: [RoleEnum.ADMIN] },
      { period: '30d', group_by: 'day' },
    );

    expect(result).toMatchObject({
      period: '30d',
      group_by: 'day',
      start_date: '2026-11-27',
      end_date: '2026-12-26',
      total: 20,
      by_status: {
        PENDING: 2,
        CONFIRMED: 3,
        REJECTED: 4,
        CANCELLED: 5,
        COMPLETED: 6,
      },
    });
    expect(result.series).toHaveLength(30);
    expect(result.series[0]).toMatchObject({
      period_start: '2026-11-27',
      total: 2,
      by_status: { PENDING: 2 },
    });
    expect(result.series[29]).toMatchObject({
      period_start: '2026-12-26',
      total: 6,
      by_status: { COMPLETED: 6 },
    });
  });

  it('maps overview cards from the agreed status counts', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

    const responses = [
      [
        { status: AppointmentStatusEnum.PENDING, count: '2' },
        { status: AppointmentStatusEnum.CONFIRMED, count: '3' },
        { status: AppointmentStatusEnum.REJECTED, count: '4' },
        { status: AppointmentStatusEnum.CANCELLED, count: '5' },
        { status: AppointmentStatusEnum.COMPLETED, count: '6' },
      ],
      [],
    ];
    let call = 0;
    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
      () => Promise.resolve(responses[call++] as ObjectLiteral[]),
    );

    const result = await service.overview(
      { sub: USER_ID, roles: [RoleEnum.ADMIN] },
      '30d',
    );

    expect(result.cards).toEqual({
      appointments_total: 20,
      appointments_pending: 2,
      appointments_confirmed: 3,
      appointments_completed: 6,
    });
  });

  it('delegates recent medical-record access to the existing scoped module', async () => {
    const examinedAt = new Date('2026-12-25T10:15:00.000Z');
    const record = {
      id: 'record-id',
      appointment_id: 'appointment-id',
      pet_id: 'pet-id',
      pet_name: 'Mochi',
      clinic_id: 'clinic-id',
      clinic_name: 'PetCare Clinic',
      appointment_date: '2026-12-24',
      examined_at: examinedAt,
    };
    recentForDashboard.mockResolvedValue([record]);
    const viewer = { sub: USER_ID, roles: [RoleEnum.CUSTOMER] };

    await expect(service.recentMedicalRecords(viewer)).resolves.toEqual({
      items: [{ ...record, examined_at: examinedAt.toISOString() }],
    });
    expect(recentForDashboard).toHaveBeenCalledWith(viewer, 5);
  });

  it('counts only eligible service appointments in the viewer scope', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));
    const rows = [
      {
        clinic_service_id: 'service-id',
        clinic_id: 'clinic-id',
        clinic_name: 'PetCare Clinic',
        service_name: 'Wellness check',
        appointment_count: '7',
      },
    ];
    let sql = '';
    let params: unknown[] = [];
    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        [sql, params] = this.getQueryAndParameters();
        return Promise.resolve(rows as ObjectLiteral[]);
      },
    );
    const viewer = { sub: USER_ID, roles: [RoleEnum.CUSTOMER] };

    await expect(service.popularServices(viewer, '7d')).resolves.toEqual({
      period: '7d',
      start_date: '2026-12-20',
      end_date: '2026-12-26',
      items: [
        {
          clinic_service_id: 'service-id',
          clinic_id: 'clinic-id',
          clinic_name: 'PetCare Clinic',
          service_name: 'Wellness check',
          appointment_count: 7,
        },
      ],
    });
    expect(sql).toContain('"appointment"."requested_by" =');
    expect(sql).toContain('"appointment"."appointment_date" BETWEEN');
    expect(sql).toContain('"appointment"."status" IN');
    expect(params).toContain(USER_ID);
    expect(params).toContain('2026-12-20');
    expect(params).toContain('2026-12-26');
    expect(params).toContain(AppointmentStatusEnum.PENDING);
    expect(params).toContain(AppointmentStatusEnum.CONFIRMED);
    expect(params).toContain(AppointmentStatusEnum.COMPLETED);
  });

  it('uses the Vietnam calendar date at midnight and builds 90-day weeks', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T17:01:00.000Z'));

    vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

    const result = await service.appointmentStatistics(
      { sub: USER_ID, roles: [RoleEnum.ADMIN] },
      { period: '90d' },
    );

    expect(result).toMatchObject({
      period: '90d',
      group_by: 'week',
      start_date: '2026-09-28',
      end_date: '2026-12-26',
    });
    expect(result.series).toHaveLength(13);
    expect(result.series[0]?.period_start).toBe('2026-09-28');
    expect(result.series.at(-1)?.period_start).toBe('2026-12-21');
  });
});
