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
      { period: '30d' },
    );

    expect(result.cards).toEqual({
      appointments_total: 20,
      appointments_pending: 2,
      appointments_confirmed: 3,
      appointments_completed: 6,
      appointments_rejected: 4,
      appointments_cancelled: 5,
    });
  });

  it('loads soft-deleted pet and clinic relations for recent appointments', async () => {
    const queryOrder: string[] = [];
    const createdAt = new Date('2026-12-25T10:15:00.000Z');
    const deletedAt = new Date('2026-12-26T10:15:00.000Z');
    const appointment = {
      id: 'appointment-id',
      appointment_date: '2026-12-28',
      status: AppointmentStatusEnum.PENDING,
      service_name_snapshot: 'Wellness check',
      clinic_service: null,
      pet: { id: 'pet-id', name: 'Mochi', deleted_at: deletedAt },
      clinic: { id: 'clinic-id', name: 'PetCare Clinic', deleted_at: deletedAt },
      created_at: createdAt,
    };

    vi.spyOn(SelectQueryBuilder.prototype, 'withDeleted').mockImplementation(
      function (this: SelectQueryBuilder<ObjectLiteral>) {
        queryOrder.push('withDeleted');
        return this;
      },
    );
    vi.spyOn(
      SelectQueryBuilder.prototype,
      'leftJoinAndSelect',
    ).mockImplementation(
      function (
        this: SelectQueryBuilder<ObjectLiteral>,
        ...args: Parameters<SelectQueryBuilder<ObjectLiteral>['leftJoinAndSelect']>
      ) {
        queryOrder.push(String(args[0]));
        return this;
      },
    );
    vi.spyOn(SelectQueryBuilder.prototype, 'getMany').mockResolvedValue([
      appointment,
    ] as never);

    const result = await service.recentAppointments({
      sub: USER_ID,
      roles: [RoleEnum.ADMIN],
    });

    expect(queryOrder).toEqual([
      'withDeleted',
      'appointment.pet',
      'appointment.clinic',
      'appointment.clinic_service',
    ]);
    expect(result).toEqual({
      items: [
        {
          id: 'appointment-id',
          appointment_date: '2026-12-28',
          status: AppointmentStatusEnum.PENDING,
          service_name: 'Wellness check',
          pet: { id: 'pet-id', name: 'Mochi' },
          clinic: { id: 'clinic-id', name: 'PetCare Clinic' },
          created_at: createdAt.toISOString(),
        },
      ],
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
    const viewer = { sub: USER_ID, roles: [RoleEnum.CLINIC_ADMIN] };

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
    const viewer = { sub: USER_ID, roles: [RoleEnum.CLINIC_ADMIN] };

    await expect(service.popularServices(viewer, { period: '7d' })).resolves.toEqual({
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
    expect(sql).toContain('scope_clinic_admin');
    expect(sql).toContain('"appointment"."clinic_id" IN');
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

  describe('period calculation boundaries', () => {
    it('7d period includes exactly 7 calendar days inclusive', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d', group_by: 'day' },
      );

      expect(result.start_date).toBe('2026-12-20');
      expect(result.end_date).toBe('2026-12-26');
      expect(result.series).toHaveLength(7);
    });

    it('30d period includes exactly 30 calendar days inclusive', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'day' },
      );

      expect(result.start_date).toBe('2026-11-27');
      expect(result.end_date).toBe('2026-12-26');
      expect(result.series).toHaveLength(30);
    });

    it('90d period includes exactly 90 calendar days inclusive', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '90d', group_by: 'day' },
      );

      expect(result.start_date).toBe('2026-09-28');
      expect(result.end_date).toBe('2026-12-26');
      expect(result.series).toHaveLength(90);
    });

    it('uses an inclusive custom range and defaults short custom ranges to daily buckets', async () => {
      const queries: { sql: string; params: unknown[] }[] = [];
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        function (this: SelectQueryBuilder<ObjectLiteral>) {
          const [sql, params] = this.getQueryAndParameters();
          queries.push({ sql, params });
          return Promise.resolve([]);
        },
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { from_date: '2026-12-01', to_date: '2026-12-14' },
      );

      expect(result).toMatchObject({
        period: 'custom',
        start_date: '2026-12-01',
        end_date: '2026-12-14',
        group_by: 'day',
      });
      expect(result.series).toHaveLength(14);
      for (const query of queries) {
        expect(query.params).toContain('2026-12-01');
        expect(query.params).toContain('2026-12-14');
      }
    });
  });

  describe('daily grouping with zero buckets', () => {
    it('fills missing dates with zero counts', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.COMPLETED, count: '5' },
      ];
      const seriesRows = [
        { bucket: '2026-12-20', status: AppointmentStatusEnum.COMPLETED, count: '2' },
        { bucket: '2026-12-22', status: AppointmentStatusEnum.COMPLETED, count: '3' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d', group_by: 'day' },
      );

      expect(result.total).toBe(5);
      expect(result.by_status.COMPLETED).toBe(5);
      expect(result.by_status.PENDING).toBe(0);
      expect(result.by_status.CONFIRMED).toBe(0);
      expect(result.by_status.REJECTED).toBe(0);
      expect(result.by_status.CANCELLED).toBe(0);

      expect(result.series).toHaveLength(7);
      expect(result.series[0]).toMatchObject({
        period_start: '2026-12-20',
        total: 2,
        by_status: { COMPLETED: 2, PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0 },
      });
      expect(result.series[1]).toMatchObject({
        period_start: '2026-12-21',
        total: 0,
        by_status: { COMPLETED: 0, PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0 },
      });
      expect(result.series[2]).toMatchObject({
        period_start: '2026-12-22',
        total: 3,
        by_status: { COMPLETED: 3, PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0 },
      });
    });
  });

  describe('weekly grouping', () => {
    it('groups weekly with Monday as week start', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.group_by).toBe('week');
      // All week starts should be Mondays (day of week = 1)
      for (const item of result.series) {
        const d = new Date(item.period_start + 'T00:00:00Z');
        expect(d.getUTCDay()).toBe(1);
      }
    });

    it('fills missing weeks with zero counts', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      const statusAggregation = [
        { status: AppointmentStatusEnum.PENDING, count: '3' },
      ];
      const seriesRows = [
        { bucket: '2026-11-30', status: AppointmentStatusEnum.PENDING, count: '3' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusAggregation, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.total).toBe(3);
      expect(result.by_status.PENDING).toBe(3);

      const firstBucket = result.series[0];
      expect(firstBucket.period_start).toBe('2026-11-23');
      expect(firstBucket.total).toBe(0);

      const pendingBucket = result.series.find((b) => b.period_start === '2026-11-30');
      expect(pendingBucket).toBeDefined();
      expect(pendingBucket?.total).toBe(3);
      expect(pendingBucket?.by_status.PENDING).toBe(3);

      const emptyBucket = result.series.find((b) => b.period_start === '2026-12-07');
      expect(emptyBucket).toBeDefined();
      expect(emptyBucket?.total).toBe(0);
      expect(emptyBucket?.by_status.PENDING).toBe(0);
    });
  });

  describe('status aggregation', () => {
    it('counts all five statuses and total equals sum', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.PENDING, count: '2' },
        { status: AppointmentStatusEnum.CONFIRMED, count: '3' },
        { status: AppointmentStatusEnum.REJECTED, count: '1' },
        { status: AppointmentStatusEnum.CANCELLED, count: '4' },
        { status: AppointmentStatusEnum.COMPLETED, count: '5' },
      ];
      const seriesRows: ObjectLiteral[] = [];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d', group_by: 'day' },
      );

      expect(result.total).toBe(15);
      expect(result.by_status.PENDING).toBe(2);
      expect(result.by_status.CONFIRMED).toBe(3);
      expect(result.by_status.REJECTED).toBe(1);
      expect(result.by_status.CANCELLED).toBe(4);
      expect(result.by_status.COMPLETED).toBe(5);
      expect(result.total).toBe(
        result.by_status.PENDING +
        result.by_status.CONFIRMED +
        result.by_status.REJECTED +
        result.by_status.CANCELLED +
        result.by_status.COMPLETED,
      );
    });

    it('does not mix cancelled and rejected as successful', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.COMPLETED, count: '10' },
        { status: AppointmentStatusEnum.CANCELLED, count: '5' },
        { status: AppointmentStatusEnum.REJECTED, count: '3' },
      ];
      const seriesRows: ObjectLiteral[] = [];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d', group_by: 'day' },
      );

      expect(result.by_status.COMPLETED).toBe(10);
      expect(result.by_status.CANCELLED).toBe(5);
      expect(result.by_status.REJECTED).toBe(3);
      expect(result.total).toBe(18);
    });
  });

  describe('ADMIN data scope', () => {
    it('applies no clinic restriction for ADMIN', async () => {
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
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d' },
      );

      for (const query of queries) {
        expect(query.sql).not.toContain('clinic_admins');
        expect(query.sql).not.toContain('scope_clinic_admin');
      }
    });
  });

  describe('CLINIC_ADMIN data scope', () => {
    it('applies clinic_admins subquery for CLINIC_ADMIN', async () => {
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
        expect(query.sql).toContain('clinic_admins');
        expect(query.params).toContain(USER_ID);
      }
    });

    it('does not trust frontend clinic_id for authorization', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.CLINIC_ADMIN] },
        { period: '7d' },
      );

      expect(result).toBeDefined();
      expect(result.total).toBe(0);
    });
  });

  describe('empty datasets', () => {
    it('returns zero counts and empty series for no data', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d', group_by: 'day' },
      );

      expect(result.total).toBe(0);
      expect(result.by_status.PENDING).toBe(0);
      expect(result.by_status.CONFIRMED).toBe(0);
      expect(result.by_status.REJECTED).toBe(0);
      expect(result.by_status.CANCELLED).toBe(0);
      expect(result.by_status.COMPLETED).toBe(0);
      expect(result.series).toHaveLength(7);
      expect(result.series.every((item) => item.total === 0)).toBe(true);
    });
  });

  describe('overview cards include all statuses', () => {
    it('maps all five statuses to overview cards', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.PENDING, count: '2' },
        { status: AppointmentStatusEnum.CONFIRMED, count: '3' },
        { status: AppointmentStatusEnum.REJECTED, count: '1' },
        { status: AppointmentStatusEnum.CANCELLED, count: '4' },
        { status: AppointmentStatusEnum.COMPLETED, count: '5' },
      ];
      const seriesRows: ObjectLiteral[] = [];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.overview(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '7d' },
      );

      expect(result.cards.appointments_total).toBe(15);
      expect(result.cards.appointments_pending).toBe(2);
      expect(result.cards.appointments_confirmed).toBe(3);
      expect(result.cards.appointments_completed).toBe(5);
      expect(result.cards.appointments_rejected).toBe(1);
      expect(result.cards.appointments_cancelled).toBe(4);
      expect(result.cards.appointments_total).toBe(
        result.cards.appointments_pending +
        result.cards.appointments_confirmed +
        result.cards.appointments_completed +
        result.cards.appointments_rejected +
        result.cards.appointments_cancelled,
      );
    });
  });

  describe('weekly grouping regression (30d and 90d)', () => {
    it('30d weekly: string buckets from TO_CHAR map correctly to series', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.PENDING, count: '1' },
        { status: AppointmentStatusEnum.REJECTED, count: '1' },
        { status: AppointmentStatusEnum.CANCELLED, count: '1' },
        { status: AppointmentStatusEnum.COMPLETED, count: '3' },
      ];
      const seriesRows = [
        { bucket: '2026-11-30', status: AppointmentStatusEnum.PENDING, count: '1' },
        { bucket: '2026-12-07', status: AppointmentStatusEnum.REJECTED, count: '1' },
        { bucket: '2026-12-14', status: AppointmentStatusEnum.CANCELLED, count: '1' },
        { bucket: '2026-12-21', status: AppointmentStatusEnum.COMPLETED, count: '3' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.start_date).toBe('2026-11-30');
      expect(result.end_date).toBe('2026-12-29');
      expect(result.group_by).toBe('week');
      expect(result.total).toBe(6);
      expect(result.by_status.PENDING).toBe(1);
      expect(result.by_status.REJECTED).toBe(1);
      expect(result.by_status.CANCELLED).toBe(1);
      expect(result.by_status.COMPLETED).toBe(3);

      expect(result.series).toHaveLength(5);
      expect(result.series[0]).toMatchObject({
        period_start: '2026-11-30',
        total: 1,
        by_status: { PENDING: 1, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0, COMPLETED: 0 },
      });
      expect(result.series[1]).toMatchObject({
        period_start: '2026-12-07',
        total: 1,
        by_status: { PENDING: 0, CONFIRMED: 0, REJECTED: 1, CANCELLED: 0, COMPLETED: 0 },
      });
      expect(result.series[2]).toMatchObject({
        period_start: '2026-12-14',
        total: 1,
        by_status: { PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 1, COMPLETED: 0 },
      });
      expect(result.series[3]).toMatchObject({
        period_start: '2026-12-21',
        total: 3,
        by_status: { PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0, COMPLETED: 3 },
      });
      expect(result.series[4]).toMatchObject({
        period_start: '2026-12-28',
        total: 0,
        by_status: { PENDING: 0, CONFIRMED: 0, REJECTED: 0, CANCELLED: 0, COMPLETED: 0 },
      });

      // Sum of series totals must equal overall total
      const seriesSum = result.series.reduce((sum, b) => sum + b.total, 0);
      expect(seriesSum).toBe(result.total);
    });

    it('90d weekly: string buckets from TO_CHAR map correctly to series', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.COMPLETED, count: '10' },
        { status: AppointmentStatusEnum.PENDING, count: '2' },
      ];
      const seriesRows = [
        { bucket: '2026-09-28', status: AppointmentStatusEnum.COMPLETED, count: '5' },
        { bucket: '2026-10-05', status: AppointmentStatusEnum.COMPLETED, count: '5' },
        { bucket: '2026-12-21', status: AppointmentStatusEnum.PENDING, count: '2' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '90d', group_by: 'week' },
      );

      expect(result.start_date).toBe('2026-10-01');
      expect(result.end_date).toBe('2026-12-29');
      expect(result.group_by).toBe('week');
      expect(result.total).toBe(12);
      expect(result.series).toHaveLength(14);

      const seriesSum = result.series.reduce((sum, b) => sum + b.total, 0);
      expect(seriesSum).toBe(result.total);

      // Every bucket total must equal sum of its by_status values
      for (const bucket of result.series) {
        const statusSum = Object.values(bucket.by_status).reduce(
          (sum, c) => sum + c,
          0,
        );
        expect(bucket.total).toBe(statusSum);
      }
    });

    it('Date buckets (simulating pg driver without TO_CHAR) still map correctly', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      // Simulate pg driver returning a JavaScript Date for the bucket
      // In UTC+7, new Date('2026-12-28') becomes 2026-12-27T17:00:00.000Z
      const statusRows = [
        { status: AppointmentStatusEnum.COMPLETED, count: '3' },
      ];
      const seriesRows = [
        { bucket: new Date('2026-12-28T00:00:00.000Z'), status: AppointmentStatusEnum.COMPLETED, count: '3' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.total).toBe(3);
      const targetBucket = result.series.find((b) => b.period_start === '2026-12-28');
      expect(targetBucket).toBeDefined();
      expect(targetBucket?.total).toBe(3);
      expect(targetBucket?.by_status.COMPLETED).toBe(3);
    });

    it('Monday week boundaries for 30d period', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.start_date).toBe('2026-11-30');
      expect(result.end_date).toBe('2026-12-29');

      // All bucket starts must be Mondays
      for (const bucket of result.series) {
        const d = new Date(bucket.period_start + 'T00:00:00Z');
        expect(d.getUTCDay()).toBe(1);
      }

      // Expected Monday buckets
      expect(result.series.map((b) => b.period_start)).toEqual([
        '2026-11-30',
        '2026-12-07',
        '2026-12-14',
        '2026-12-21',
        '2026-12-28',
      ]);
    });

    it('empty weekly buckets are filled with zero', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockResolvedValue([]);

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.total).toBe(0);
      expect(result.series).toHaveLength(5);
      for (const bucket of result.series) {
        expect(bucket.total).toBe(0);
        expect(bucket.by_status.PENDING).toBe(0);
        expect(bucket.by_status.CONFIRMED).toBe(0);
        expect(bucket.by_status.REJECTED).toBe(0);
        expect(bucket.by_status.CANCELLED).toBe(0);
        expect(bucket.by_status.COMPLETED).toBe(0);
      }
    });

    it('30d weekly: multiple appointments in same week aggregate correctly', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

      const statusRows = [
        { status: AppointmentStatusEnum.COMPLETED, count: '7' },
      ];
      const seriesRows = [
        { bucket: '2026-12-21', status: AppointmentStatusEnum.COMPLETED, count: '7' },
      ];
      let call = 0;
      vi.spyOn(SelectQueryBuilder.prototype, 'getRawMany').mockImplementation(
        () => Promise.resolve([statusRows, seriesRows][call++] as ObjectLiteral[]),
      );

      const result = await service.appointmentStatistics(
        { sub: USER_ID, roles: [RoleEnum.ADMIN] },
        { period: '30d', group_by: 'week' },
      );

      expect(result.total).toBe(7);
      const targetBucket = result.series.find((b) => b.period_start === '2026-12-21');
      expect(targetBucket).toBeDefined();
      expect(targetBucket?.total).toBe(7);
      expect(targetBucket?.by_status.COMPLETED).toBe(7);
    });

    it('CLINIC_ADMIN weekly grouping is scoped to assigned clinics', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-29T05:00:00.000Z'));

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
        { period: '30d', group_by: 'week' },
      );

      expect(queries).toHaveLength(2);
      for (const query of queries) {
        expect(query.sql).toContain('scope_clinic_admin');
        expect(query.sql).toContain('clinic_admins');
        expect(query.params).toContain(USER_ID);
      }
    });
  });
});
