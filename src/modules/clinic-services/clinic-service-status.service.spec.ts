import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicServiceStatusService } from './clinic-service-status.service.js';

describe('ClinicServiceStatusService', () => {
  const clinicId = 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10';
  const serviceId = '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814';
  const row = {
    id: serviceId,
    clinic_id: clinicId,
    name: 'Wellness check',
    description: null,
    symptoms: 'Sốt, nôn',
    price: '250000.00',
    duration_minutes: 30,
    is_active: true,
    created_at: new Date('2026-12-01T10:00:00.000Z'),
    updated_at: new Date('2026-12-01T10:00:00.000Z'),
  };
  const adminUser = {
    sub: 'admin-user',
    roles: [RoleEnum.ADMIN],
  } as AuthenticatedUser;
  const clinicAdmin = {
    sub: 'clinic-admin-user',
    roles: [RoleEnum.CLINIC_ADMIN],
  } as AuthenticatedUser;

  let query: ReturnType<typeof vi.fn>;
  let findClinicAdmin: ReturnType<typeof vi.fn>;
  let manager: EntityManager;
  let dataSource: DataSource;
  let clinicAdmins: Repository<ClinicAdminEntity>;
  let service: ClinicServiceStatusService;

  beforeEach(() => {
    query = vi.fn();
    findClinicAdmin = vi.fn();
    manager = { query } as unknown as EntityManager;
    dataSource = {
      transaction: vi.fn((callback: (transaction: EntityManager) => unknown) =>
        callback(manager),
      ),
    } as unknown as DataSource;
    clinicAdmins = {
      findOne: findClinicAdmin,
    } as unknown as Repository<ClinicAdminEntity>;
    service = new ClinicServiceStatusService(
      dataSource,
      clinicAdmins,
      { t: (key: string) => key } as unknown as I18nService,
    );
  });

  it('allows ADMIN to update the owned service and refreshes updated_at atomically', async () => {
    query
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ has_active_appointments: false }])
      .mockResolvedValueOnce([
        [{ ...row, is_active: false, price: '250000.00' }],
        1,
      ]);

    const result = await service.updateStatus(
      clinicId,
      serviceId,
      false,
      adminUser,
    );

    expect(result).toEqual({ ...row, is_active: false, price: 250000 });
    expect(findClinicAdmin).not.toHaveBeenCalled();
    expect(query.mock.calls[0]?.[1]).toEqual([serviceId, clinicId]);
    expect(query.mock.calls[2]?.[0]).toContain(
      'SET is_active = $1, updated_at = CURRENT_TIMESTAMP',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      'WHERE id = $2 AND clinic_id = $3 AND deleted_at IS NULL',
    );
  });

  it('allows a CLINIC_ADMIN assigned to the clinic', async () => {
    findClinicAdmin.mockResolvedValueOnce(
      { user_id: clinicAdmin.sub, clinic_id: clinicId } as ClinicAdminEntity,
    );
    query
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ has_active_appointments: false }])
      .mockResolvedValueOnce([[{ ...row, is_active: false }], 1]);

    const result = await service.updateStatus(
      clinicId,
      serviceId,
      false,
      clinicAdmin,
    );

    expect(result.is_active).toBe(false);
    expect(findClinicAdmin).toHaveBeenCalledWith({
      where: { user_id: clinicAdmin.sub, clinic_id: clinicId },
    });
  });

  it('rejects an unassigned CLINIC_ADMIN before looking up the service', async () => {
    findClinicAdmin.mockResolvedValueOnce(null);

    await expect(
      service.updateStatus(clinicId, serviceId, false, clinicAdmin),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing service or a service owned by another clinic', async () => {
    query.mockResolvedValueOnce([]);

    await expect(
      service.updateStatus(clinicId, serviceId, true, adminUser),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(query.mock.calls[0]?.[0]).toContain(
      'WHERE id = $1 AND clinic_id = $2',
    );
  });

  it('blocks deactivation while a PENDING or CONFIRMED appointment exists', async () => {
    query
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ has_active_appointments: true }]);

    await expect(
      service.updateStatus(clinicId, serviceId, false, adminUser),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'SERVICE_HAS_ACTIVE_APPOINTMENTS',
      },
    });
    expect(query.mock.calls[1]?.[1]?.[2]).toEqual(['PENDING', 'CONFIRMED']);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('allows activation without checking appointment conflicts', async () => {
    query
      .mockResolvedValueOnce([{ ...row, is_active: false }])
      .mockResolvedValueOnce([[{ ...row, is_active: true }], 1]);

    const result = await service.updateStatus(clinicId, serviceId, true, adminUser);

    expect(result.is_active).toBe(true);
    expect(result).not.toHaveProperty('0');
    expect(query).toHaveBeenCalledTimes(2);
  });
});
