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

const ALL_DASHBOARD_ROLES = [
  RoleEnum.ADMIN,
  RoleEnum.CLINIC_ADMIN,
  RoleEnum.CUSTOMER,
];

describe('DashboardController contract', () => {
  it.each([
    'overview',
    'appointmentStatistics',
    'recentAppointments',
    'recentMedicalRecords',
  ] as const)(
    '%s allows only the three scoped dashboard roles',
    (methodName) => {
      const handler = Object.getOwnPropertyDescriptor(
        DashboardController.prototype,
        methodName,
      )?.value;
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(
        ALL_DASHBOARD_ROLES,
      );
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
    const viewer = { sub: 'viewer-id', roles: [RoleEnum.CUSTOMER] };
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
    const viewer = { sub: 'viewer-id', roles: [RoleEnum.CUSTOMER] };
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
    expect(dashboard.popularServices).toHaveBeenCalledWith(viewer, '7d');
  });

  it('defaults the overview period to 30 calendar days', () => {
    expect(new DashboardOverviewQueryDto().period).toBe('30d');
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
