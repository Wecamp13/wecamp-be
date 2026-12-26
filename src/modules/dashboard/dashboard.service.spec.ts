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
    service = new DashboardService(dataSource.getRepository(AppointmentEntity));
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
});
