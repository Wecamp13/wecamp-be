import 'reflect-metadata';
import { validateSync } from 'class-validator';
import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  AppointmentStatisticsQueryDto,
  DashboardOverviewQueryDto,
  DashboardPopularServicesQueryDto,
} from './dto/dashboard-query.dto.js';
import { DashboardController } from './dashboard.controller.js';

const INTERNAL_DASHBOARD_ROLES = [
  RoleEnum.ADMIN,
  RoleEnum.CLINIC_ADMIN,
];

describe('DashboardController contract', () => {
  it.each([
    'overview',
    'appointmentStatistics',
    'recentAppointments',
    'recentMedicalRecords',
  ] as const)(
    '%s allows only Admin and Clinic Admin',
    (methodName) => {
      const handler = Object.getOwnPropertyDescriptor(
        DashboardController.prototype,
        methodName,
      )?.value;
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(INTERNAL_DASHBOARD_ROLES);
    },
  );

  it('limits popular services to Admin and Clinic Admin', () => {
    const handler = Object.getOwnPropertyDescriptor(
      DashboardController.prototype,
      'popularServices',
    )?.value;
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      RoleEnum.ADMIN,
      RoleEnum.CLINIC_ADMIN,
    ]);
  });

  it('forwards the signed-in viewer to the recent appointment service', async () => {
    const viewer = { sub: 'viewer-id', roles: [RoleEnum.CLINIC_ADMIN] };
    const dashboard = {
      recentAppointments: vi.fn().mockResolvedValue({ items: [] }),
    };
    const controller = new DashboardController(dashboard as never);

    await expect(
      controller.recentAppointments({ user: viewer } as never),
    ).resolves.toEqual({ items: [] });
    expect(dashboard.recentAppointments).toHaveBeenCalledWith(viewer);
  });

  it('forwards the signed-in viewer to the medical-record service path', async () => {
    const viewer = { sub: 'viewer-id', roles: [RoleEnum.ADMIN] };
    const dashboard = {
      recentMedicalRecords: vi.fn().mockResolvedValue({ items: [] }),
    };
    const controller = new DashboardController(dashboard as never);

    await expect(
      controller.recentMedicalRecords({ user: viewer } as never),
    ).resolves.toEqual({ items: [] });
    expect(dashboard.recentMedicalRecords).toHaveBeenCalledWith(viewer);
  });

  it('forwards the selected popular-services period', async () => {
    const viewer = { sub: 'viewer-id', roles: [RoleEnum.ADMIN] };
    const dashboard = {
      popularServices: vi.fn().mockResolvedValue({ period: '7d', items: [] }),
    };
    const controller = new DashboardController(dashboard as never);
    const query = Object.assign(new DashboardPopularServicesQueryDto(), {
      period: '7d' as const,
    });

    await expect(
      controller.popularServices({ user: viewer } as never, query),
    ).resolves.toEqual({ period: '7d', items: [] });
    expect(dashboard.popularServices).toHaveBeenCalledWith(viewer, query);
  });

  it('leaves default period resolution to the service', () => {
    expect(new DashboardOverviewQueryDto().period).toBeUndefined();
  });

  it.each(['7d', '30d', '90d'] as const)(
    'accepts the supported %s period',
    (period) => {
      const query = Object.assign(new DashboardOverviewQueryDto(), { period });
      expect(validateSync(query)).toHaveLength(0);
    },
  );

  it('rejects a period outside the supported contract', () => {
    const query = Object.assign(new DashboardOverviewQueryDto(), {
      period: '14d',
    });
    expect(
      validateSync(query).some((error) => error.property === 'period'),
    ).toBe(true);
  });

  it('accepts a complete custom date range without a period', () => {
    const query = Object.assign(new DashboardOverviewQueryDto(), {
      from_date: '2026-12-01',
      to_date: '2026-12-29',
    });
    expect(validateSync(query)).toHaveLength(0);
  });

  it.each([
    { from_date: '2026-12-01' },
    { from_date: '2026-12-29', to_date: '2026-12-01' },
    { from_date: '2026-01-01', to_date: '2026-04-01' },
    { period: '30d', from_date: '2026-12-01', to_date: '2026-12-29' },
    { from_date: '2026-02-30', to_date: '2026-03-01' },
  ])('rejects an invalid custom range: %o', (range) => {
    const query = Object.assign(new DashboardOverviewQueryDto(), range);
    expect(validateSync(query).some((error) =>
      error.property === 'from_date' || error.property === 'to_date',
    )).toBe(true);
  });

  it.each(['day', 'week'] as const)(
    'accepts %s grouping for appointment statistics',
    (group_by) => {
      const query = Object.assign(new AppointmentStatisticsQueryDto(), {
        group_by,
      });
      expect(validateSync(query)).toHaveLength(0);
    },
  );

  it('rejects unsupported appointment grouping', () => {
    const query = Object.assign(new AppointmentStatisticsQueryDto(), {
      group_by: 'month',
    });
    expect(
      validateSync(query).some((error) => error.property === 'group_by'),
    ).toBe(true);
  });
});
