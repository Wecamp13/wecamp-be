import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource, type Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import type { CreateClinicServiceDto } from './dto/create-clinic-service.dto.js';
import type { UpdateClinicServiceDto } from './dto/update-clinic-service.dto.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';
import { ClinicServicesService } from './clinic-services.service.js';

describe('ClinicServicesService', () => {
  const clinicId = '10000000-0000-4000-8000-000000000001';
  const now = new Date('2026-01-01T00:00:00.000Z');
  const clinic = Object.assign(new ClinicEntity(), {
    id: clinicId,
    is_active: true,
  });
  const activeService = Object.assign(new ClinicServiceEntity(), {
    id: '20000000-0000-4000-8000-000000000001',
    clinic_id: clinicId,
    name: 'Consultation',
    description: null,
    symptoms: null,
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  const transactionClinicRepository = {
    findOne: vi.fn(),
  };
  const transactionClinicAdminRepository = {
    findOne: vi.fn(),
  };
  const transactionAppointmentRepository = {
    exists: vi.fn(),
  };
  const transactionClinicServiceRepository = {
    create: vi.fn((values: Partial<ClinicServiceEntity>) =>
      Object.assign(new ClinicServiceEntity(), {
        id: '20000000-0000-4000-8000-000000000010',
        created_at: now,
        updated_at: now,
        ...values,
      }),
    ),
    save: vi.fn((service: ClinicServiceEntity) => Promise.resolve(service)),
    findOne: vi.fn(),
    update: vi.fn(),
    findOneBy: vi.fn(),
  };
  const transactionManager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === ClinicEntity) {
        return transactionClinicRepository;
      }

      if (entity === ClinicAdminEntity) {
        return transactionClinicAdminRepository;
      }

      if (entity === AppointmentEntity) {
        return transactionAppointmentRepository;
      }

      return transactionClinicServiceRepository;
    }),
  };
  const transaction = vi.fn(
    async (
      callback: (manager: typeof transactionManager) => Promise<unknown>,
    ) => callback(transactionManager),
  );
  const dataSource = { transaction };
  const clinics = {
    findOneBy: vi.fn<Repository<ClinicEntity>['findOneBy']>(),
  };
  const clinicServices = {
    findAndCount: vi.fn<Repository<ClinicServiceEntity>['findAndCount']>(),
    find: vi.fn<Repository<ClinicServiceEntity>['find']>(),
    findOneBy: vi.fn<Repository<ClinicServiceEntity>['findOneBy']>(),
  };
  const clinicAdmins = {
    findOneBy: vi.fn<Repository<ClinicAdminEntity>['findOneBy']>(),
  };
  const i18n = { t: vi.fn((key: string) => key) };
  let service: ClinicServicesService;

  beforeEach(async () => {
    vi.clearAllMocks();
    clinics.findOneBy.mockResolvedValue(clinic);
    clinicServices.findAndCount.mockResolvedValue([[activeService], 1]);
    clinicServices.find.mockResolvedValue([activeService]);
    clinicServices.findOneBy.mockResolvedValue(activeService);
    clinicAdmins.findOneBy.mockResolvedValue(null);
    transactionClinicRepository.findOne.mockResolvedValue(clinic);
    transactionClinicAdminRepository.findOne.mockResolvedValue({
      user_id: 'clinic-admin-user',
      clinic_id: clinicId,
    });
    transactionClinicServiceRepository.save.mockImplementation(
      async (record: ClinicServiceEntity) => record,
    );
    transactionClinicServiceRepository.update.mockResolvedValue({
      affected: 1,
    });
    transactionClinicServiceRepository.findOne.mockResolvedValue(activeService);
    transactionClinicServiceRepository.findOneBy.mockResolvedValue(
      activeService,
    );
    transactionAppointmentRepository.exists.mockResolvedValue(false);
    transaction.mockClear();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ClinicServicesService,
        { provide: getRepositoryToken(ClinicEntity), useValue: clinics },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: clinicServices,
        },
        {
          provide: getRepositoryToken(ClinicAdminEntity),
          useValue: clinicAdmins,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: I18nService, useValue: i18n },
      ],
    }).compile();

    service = moduleRef.get(ClinicServicesService);
  });

  it('queries active services only within the requested clinic and maps numeric prices', async () => {
    await expect(
      service.findActiveByClinic(clinicId, { page: 1, limit: 10 }),
    ).resolves.toEqual({
      items: [
        {
          id: activeService.id,
          clinic_id: activeService.clinic_id,
          name: activeService.name,
          description: activeService.description,
          symptoms: activeService.symptoms,
          price: 50,
          duration_minutes: activeService.duration_minutes,
          is_active: activeService.is_active,
          created_at: activeService.created_at,
          updated_at: activeService.updated_at,
        },
      ],
      meta: { page: 1, limit: 10, total: 1, total_pages: 1 },
    });

    expect(clinics.findOneBy).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
    expect(clinicServices.findAndCount).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true, deleted_at: expect.anything() },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: 0,
      take: 10,
    });
  });

  it('returns an empty page when the clinic has no active services', async () => {
    clinicServices.findAndCount.mockResolvedValue([[], 0]);

    await expect(
      service.findActiveByClinic(clinicId, { page: 1, limit: 10 }),
    ).resolves.toEqual({
      items: [],
      meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
    });
  });

  it('includes inactive services for an assigned clinic admin so they can reactivate them', async () => {
    const inactiveService = Object.assign(new ClinicServiceEntity(), activeService, {
      is_active: false,
    });
    clinicServices.findAndCount.mockResolvedValue([[inactiveService], 1]);
    clinicAdmins.findOneBy.mockResolvedValue(new ClinicAdminEntity());
    const clinicAdmin: AuthenticatedUser = {
      sub: 'clinic-admin-user',
      email: 'clinic-admin@example.test',
      name: 'Clinic Admin',
      roles: [RoleEnum.CLINIC_ADMIN],
      jti: 'clinic-admin-token',
    };

    await expect(
      service.findActiveByClinic(
        clinicId,
        { page: 1, limit: 10 },
        clinicAdmin,
      ),
    ).resolves.toMatchObject({ items: [{ is_active: false }] });
    expect(clinicServices.findAndCount).toHaveBeenCalledWith({
      where: { clinic_id: clinicId, deleted_at: expect.anything() },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: 0,
      take: 10,
    });
  });

  it('uses the requested page and limit when querying clinic services', async () => {
    clinicServices.findAndCount.mockResolvedValue([[activeService], 21]);

    await expect(
      service.findActiveByClinic(clinicId, { page: 2, limit: 10 }),
    ).resolves.toMatchObject({
      items: [{ id: activeService.id }],
      meta: { page: 2, limit: 10, total: 21, total_pages: 3 },
    });

    expect(clinicServices.findAndCount).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true, deleted_at: expect.anything() },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: 10,
      take: 10,
    });
  });

  it('returns not found without querying services when the clinic does not exist', async () => {
    clinics.findOneBy.mockResolvedValue(null);

    await expect(
      service.findActiveByClinic(clinicId, { page: 1, limit: 10 }),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.clinic_not_found',
        error: 'Not Found',
      },
    });
    expect(clinicServices.findAndCount).not.toHaveBeenCalled();
  });

  it('returns not found without querying services when the clinic is inactive', async () => {
    clinics.findOneBy.mockResolvedValue(
      Object.assign(new ClinicEntity(), clinic, { is_active: false }),
    );

    await expect(
      service.findActiveByClinic(clinicId, { page: 1, limit: 10 }),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.clinic_not_found',
        error: 'Not Found',
      },
    });

    expect(clinicServices.findAndCount).not.toHaveBeenCalled();
  });

  it('propagates repository failures for Nest to return as a server error', async () => {
    const error = new Error('database unavailable');
    clinics.findOneBy.mockRejectedValue(error);

    await expect(
      service.findActiveByClinic(clinicId, { page: 1, limit: 10 }),
    ).rejects.toBe(error);
  });

  it('finds a service by both IDs and maps the full active service response', async () => {
    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).resolves.toEqual({
      id: activeService.id,
      clinic_id: clinicId,
      name: 'Consultation',
      description: null,
      symptoms: null,
      price: 50,
      duration_minutes: 30,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    expect(clinics.findOneBy).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
    expect(clinicServices.findOneBy).toHaveBeenCalledExactlyOnceWith({
      id: activeService.id,
      clinic_id: clinicId,
      deleted_at: expect.anything(),
      is_active: true,
    });
  });

  it('returns not found when the service does not exist in the requested clinic', async () => {
    clinicServices.findOneBy.mockResolvedValue(null);

    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.service_not_found',
        error: 'Not Found',
      },
    });
  });

  it('hides inactive services as not found', async () => {
    clinicServices.findOneBy.mockResolvedValue(null);

    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.service_not_found',
        error: 'Not Found',
      },
    });
  });

  it('hides inactive clinics without querying their services', async () => {
    clinics.findOneBy.mockResolvedValue(
      Object.assign(new ClinicEntity(), clinic, { is_active: false }),
    );

    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.clinic_not_found',
        error: 'Not Found',
      },
    });
    expect(clinicServices.findOneBy).not.toHaveBeenCalled();
  });

  it('returns not found when the parent clinic does not exist', async () => {
    clinics.findOneBy.mockResolvedValue(null);

    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.clinic_not_found',
        error: 'Not Found',
      },
    });
    expect(clinicServices.findOneBy).not.toHaveBeenCalled();
  });

  it('propagates service repository failures', async () => {
    const error = new Error('database unavailable');
    clinicServices.findOneBy.mockRejectedValue(error);

    await expect(
      service.findActiveOneByClinic(clinicId, activeService.id),
    ).rejects.toBe(error);
  });

  it('creates an ADMIN service using the clinic path and transaction defaults', async () => {
    const dto: CreateClinicServiceDto = {
      name: 'General consultation',
      price: 45.5,
      duration_minutes: 30,
    };
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(service.createForClinic(clinicId, dto, admin)).resolves.toMatchObject({
      clinic_id: clinicId,
      name: dto.name,
      description: null,
      symptoms: null,
      price: dto.price,
      duration_minutes: dto.duration_minutes,
      is_active: true,
    });

    expect(transaction).toHaveBeenCalledOnce();
    expect(transactionClinicServiceRepository.create).toHaveBeenCalledWith({
      clinic_id: clinicId,
      name: dto.name,
      description: null,
      symptoms: null,
      price: '45.5',
      duration_minutes: 30,
      is_active: true,
    });
    expect(transactionClinicServiceRepository.save).toHaveBeenCalledOnce();
    expect(transactionClinicAdminRepository.findOne).not.toHaveBeenCalled();
  });

  it('creates a clinic-admin service only after checking the assigned clinic', async () => {
    const dto: CreateClinicServiceDto = {
      name: 'Grooming',
      description: 'Basic grooming',
      symptoms: 'Ngứa da, rụng lông',
      price: 25,
      duration_minutes: 45,
      is_active: false,
    };
    const clinicAdmin: AuthenticatedUser = {
      sub: 'clinic-admin-user',
      email: 'clinic-admin@example.test',
      name: 'Clinic Admin',
      roles: [RoleEnum.CLINIC_ADMIN],
      jti: 'clinic-admin-token',
    };

    await expect(
      service.createForClinic(clinicId, dto, clinicAdmin),
    ).resolves.toMatchObject({
      name: 'Grooming',
      description: 'Basic grooming',
      symptoms: 'Ngứa da, rụng lông',
    });

    expect(transactionClinicAdminRepository.findOne).toHaveBeenCalledWith({
      where: { user_id: clinicAdmin.sub, clinic_id: clinicId },
      lock: { mode: 'pessimistic_read' },
    });
    expect(transactionClinicServiceRepository.create).toHaveBeenCalledWith({
      clinic_id: clinicId,
      name: 'Grooming',
      description: 'Basic grooming',
      symptoms: 'Ngứa da, rụng lông',
      price: '25',
      duration_minutes: 45,
      is_active: false,
    });
  });

  it('rejects unassigned clinic admins without persisting a service', async () => {
    transactionClinicAdminRepository.findOne.mockResolvedValue(null);
    const clinicAdmin: AuthenticatedUser = {
      sub: 'unassigned-clinic-admin',
      email: 'unassigned@example.test',
      name: 'Unassigned',
      roles: [RoleEnum.CLINIC_ADMIN],
      jti: 'unassigned-token',
    };

    await expect(
      service.createForClinic(
        clinicId,
        { name: 'Consultation', price: 10, duration_minutes: 15 },
        clinicAdmin,
      ),
    ).rejects.toMatchObject({ status: 403 });

    expect(transactionClinicServiceRepository.save).not.toHaveBeenCalled();
  });

  it('rejects missing clinics before persisting a service', async () => {
    transactionClinicRepository.findOne.mockResolvedValue(null);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.createForClinic(
        clinicId,
        { name: 'Consultation', price: 10, duration_minutes: 15 },
        admin,
      ),
    ).rejects.toMatchObject({ status: 404 });

    expect(transactionClinicAdminRepository.findOne).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.save).not.toHaveBeenCalled();
  });

  it('rejects service writes when the clinic is inactive', async () => {
    transactionClinicRepository.findOne.mockResolvedValue(
      Object.assign(new ClinicEntity(), clinic, { is_active: false }),
    );
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.createForClinic(
        clinicId,
        { name: 'Consultation', price: 10, duration_minutes: 15 },
        admin,
      ),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      service.updateForClinic(
        clinicId,
        activeService.id,
        { name: 'Updated' },
        admin,
      ),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      service.deleteForClinic(clinicId, activeService.id, admin),
    ).rejects.toMatchObject({ status: 404 });

    expect(transactionClinicServiceRepository.save).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.findOne).not.toHaveBeenCalled();
  });

  it('propagates persistence failures so the transaction can roll back', async () => {
    const error = new Error('database unavailable');
    transactionClinicServiceRepository.save.mockRejectedValue(error);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.createForClinic(
        clinicId,
        { name: 'Consultation', price: 10, duration_minutes: 15 },
        admin,
      ),
    ).rejects.toBe(error);

    expect(transaction).toHaveBeenCalledOnce();
    expect(transactionClinicServiceRepository.save).toHaveBeenCalledOnce();
  });

  it('updates only supplied fields for the requested clinic and preserves the rest', async () => {
    const updatedAt = new Date('2026-01-03T00:00:00.000Z');
    const updatedService = Object.assign(
      new ClinicServiceEntity(),
      activeService,
      { name: 'Updated consultation', updated_at: updatedAt },
    );
    transactionClinicServiceRepository.findOneBy.mockResolvedValue(
      updatedService,
    );
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };
    const dto: UpdateClinicServiceDto = { name: 'Updated consultation' };

    await expect(
      service.updateForClinic(clinicId, activeService.id, dto, admin),
    ).resolves.toEqual({
      id: activeService.id,
      clinic_id: clinicId,
      name: 'Updated consultation',
      description: null,
      symptoms: null,
      price: 50,
      duration_minutes: 30,
      is_active: true,
      created_at: now,
      updated_at: updatedAt,
    });

    expect(transactionClinicServiceRepository.update).toHaveBeenCalledOnce();
    const [where, changes] =
      transactionClinicServiceRepository.update.mock.calls[0];
    expect(where).toMatchObject({
      id: activeService.id,
      clinic_id: clinicId,
      deleted_at: expect.anything(),
    });
    expect(changes).toMatchObject({
      name: 'Updated consultation',
      updated_at: expect.any(Date),
    });
    expect(changes).not.toHaveProperty('price');
    expect(changes).not.toHaveProperty('description');
    expect(changes).not.toHaveProperty('symptoms');
    expect(transactionClinicServiceRepository.findOneBy).toHaveBeenCalledWith({
      id: activeService.id,
      clinic_id: clinicId,
      deleted_at: expect.anything(),
    });
  });

  it('updates and clears service symptoms without touching other fields', async () => {
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await service.updateForClinic(
      clinicId,
      activeService.id,
      { symptoms: 'Sốt, nôn' },
      admin,
    );
    expect(transactionClinicServiceRepository.update).toHaveBeenLastCalledWith(
      {
        id: activeService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
      },
      expect.objectContaining({ symptoms: 'Sốt, nôn' }),
    );

    await service.updateForClinic(
      clinicId,
      activeService.id,
      { symptoms: null },
      admin,
    );
    expect(transactionClinicServiceRepository.update).toHaveBeenLastCalledWith(
      {
        id: activeService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
      },
      expect.objectContaining({ symptoms: null }),
    );
  });

  it('checks clinic assignment before updating for a CLINIC_ADMIN', async () => {
    const clinicAdmin: AuthenticatedUser = {
      sub: 'clinic-admin-user',
      email: 'clinic-admin@example.test',
      name: 'Clinic Admin',
      roles: [RoleEnum.CLINIC_ADMIN],
      jti: 'clinic-admin-token',
    };

    await service.updateForClinic(
      clinicId,
      activeService.id,
      { description: 'Updated description' },
      clinicAdmin,
    );

    expect(transactionClinicAdminRepository.findOne).toHaveBeenCalledWith({
      where: { user_id: clinicAdmin.sub, clinic_id: clinicId },
      lock: { mode: 'pessimistic_read' },
    });
    expect(transactionClinicServiceRepository.update).toHaveBeenCalledWith(
      {
        id: activeService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
      },
      expect.objectContaining({ description: 'Updated description' }),
    );
  });

  it('rejects updates when the service is missing or belongs to another clinic', async () => {
    transactionClinicServiceRepository.update.mockResolvedValue({
      affected: 0,
    });
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.updateForClinic(
        clinicId,
        activeService.id,
        { name: 'Updated' },
        admin,
      ),
    ).rejects.toMatchObject({ status: 404 });

    expect(transactionClinicServiceRepository.findOneBy).not.toHaveBeenCalled();
  });

  it('rejects empty updates before opening a transaction', async () => {
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.updateForClinic(
        clinicId,
        activeService.id,
        {},
        admin,
      ),
    ).rejects.toMatchObject({ status: 400 });

    expect(transaction).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
  });

  it('propagates update failures so the transaction can roll back', async () => {
    const error = new Error('database unavailable');
    transactionClinicServiceRepository.update.mockRejectedValue(error);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.updateForClinic(
        clinicId,
        activeService.id,
        { name: 'Updated' },
        admin,
      ),
    ).rejects.toBe(error);

    expect(transaction).toHaveBeenCalledOnce();
    expect(transactionClinicServiceRepository.update).toHaveBeenCalledOnce();
  });

  it('soft-deletes a service when it has no pending or confirmed appointments', async () => {
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.deleteForClinic(clinicId, activeService.id, admin),
    ).resolves.toBeNull();

    expect(transactionClinicServiceRepository.findOne).toHaveBeenCalledWith({
      where: {
        id: activeService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
      },
      lock: { mode: 'pessimistic_write' },
    });
    expect(transactionAppointmentRepository.exists).toHaveBeenCalledExactlyOnceWith({
      where: {
        clinic_id: clinicId,
        clinic_service_id: activeService.id,
        status: expect.anything(),
      },
    });
    expect(
      transactionAppointmentRepository.exists.mock.calls[0]?.[0].where.status
        .value,
    ).toEqual(['PENDING', 'CONFIRMED']);
    expect(transactionClinicServiceRepository.update).toHaveBeenCalledWith(
      {
        id: activeService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
      },
      {
        deleted_at: expect.any(Date),
        updated_at: expect.any(Date),
      },
    );
  });

  it('blocks deletion while pending or confirmed appointments exist', async () => {
    transactionAppointmentRepository.exists.mockResolvedValue(true);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.deleteForClinic(clinicId, activeService.id, admin),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'SERVICE_HAS_ACTIVE_APPOINTMENTS',
        message: 'errors.clinic_services.service_has_active_appointments',
      },
    });

    expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
  });

  it('returns not found for missing or soft-deleted services', async () => {
    transactionClinicServiceRepository.findOne.mockResolvedValue(null);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.deleteForClinic(clinicId, activeService.id, admin),
    ).rejects.toMatchObject({ status: 404 });

    expect(transactionAppointmentRepository.exists).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
  });

  it('checks clinic assignment before allowing a clinic admin delete', async () => {
    const clinicAdmin: AuthenticatedUser = {
      sub: 'clinic-admin-user',
      email: 'clinic-admin@example.test',
      name: 'Clinic Admin',
      roles: [RoleEnum.CLINIC_ADMIN],
      jti: 'clinic-admin-token',
    };

    await expect(
      service.deleteForClinic(clinicId, activeService.id, clinicAdmin),
    ).resolves.toBeNull();

    expect(transactionClinicAdminRepository.findOne).toHaveBeenCalledWith({
      where: { user_id: clinicAdmin.sub, clinic_id: clinicId },
      lock: { mode: 'pessimistic_read' },
    });
    expect(transactionClinicServiceRepository.update).toHaveBeenCalledOnce();
  });

  it('propagates service lookup failures without modifying appointment history', async () => {
    const error = new Error('database unavailable');
    transactionClinicServiceRepository.findOne.mockRejectedValue(error);
    const admin: AuthenticatedUser = {
      sub: 'system-admin',
      email: 'admin@example.test',
      name: 'Admin',
      roles: [RoleEnum.ADMIN],
      jti: 'admin-token',
    };

    await expect(
      service.deleteForClinic(clinicId, activeService.id, admin),
    ).rejects.toBe(error);

    expect(transactionAppointmentRepository.exists).not.toHaveBeenCalled();
    expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
  });
});

describe('ClinicServicesService.searchActiveServices', () => {
  const deletedAt = new Date('2026-01-01T00:00:00.000Z');
  const makeClinic = (values: Partial<ClinicEntity> & Pick<ClinicEntity, 'id' | 'name'>) =>
    Object.assign(new ClinicEntity(), {
      description: null,
      address: null,
      city: null,
      phone: null,
      email: null,
      logo_url: null,
      is_active: true,
      deleted_at: null,
      ...values,
    });
  const makeService = (
    values: Partial<ClinicServiceEntity> & Pick<ClinicServiceEntity, 'id' | 'clinic_id' | 'name'>,
  ) =>
    Object.assign(new ClinicServiceEntity(), {
      description: null,
      symptoms: null,
      price: '100.00',
      duration_minutes: 30,
      is_active: true,
      deleted_at: null,
      ...values,
    });

  const clinicA = makeClinic({ id: 'clinic-a', name: 'Clinic A' });
  const clinicB = makeClinic({ id: 'clinic-b', name: 'Clinic B' });
  const sunrise = makeClinic({
    id: 'clinic-sunrise',
    name: 'Sunrise Pet Clinic',
    city: 'Ho Chi Minh City',
    address: '18 Nguyen Hue, District 1',
  });
  const hiddenClinic = makeClinic({
    id: 'clinic-hidden',
    name: 'Hidden Clinic',
    city: 'Ho Chi Minh City',
    is_active: false,
  });

  const clinicServices = {
    find: vi.fn<Repository<ClinicServiceEntity>['find']>(),
  };
  let service: ClinicServicesService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ClinicServicesService,
        { provide: getRepositoryToken(ClinicEntity), useValue: { findOneBy: vi.fn() } },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: clinicServices,
        },
        { provide: getRepositoryToken(ClinicAdminEntity), useValue: { findOneBy: vi.fn() } },
        { provide: DataSource, useValue: { transaction: vi.fn() } },
        { provide: I18nService, useValue: { t: vi.fn((key: string) => key) } },
      ],
    }).compile();

    service = moduleRef.get(ClinicServicesService);
  });

  it('queries active services of active clinics and matches keywords directly', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({ id: 'a-general', clinic_id: clinicA.id, name: 'General consultation', price: '50.00', clinic: clinicA }),
      makeService({ id: 'b-vaccination', clinic_id: clinicB.id, name: 'Vaccination', price: '25.00', clinic: clinicB }),
      makeService({ id: 'sunrise-vaccination', clinic_id: sunrise.id, name: 'Vaccination', description: 'Routine vaccination', price: '350000.00', duration_minutes: 20, clinic: sunrise }),
    ]);

    const results = await service.searchActiveServices({ keyword: 'vaccination' });

    expect(clinicServices.find).toHaveBeenCalledExactlyOnceWith({
      where: {
        is_active: true,
        deleted_at: expect.anything(),
        clinic: { is_active: true, deleted_at: expect.anything() },
      },
      relations: { clinic: true },
      order: { name: 'ASC', id: 'ASC' },
    });
    expect(results).toEqual([
      {
        clinic: {
          id: clinicB.id,
          name: 'Clinic B',
          description: null,
          address: null,
          city: null,
          phone: null,
          email: null,
          logo_url: null,
        },
        service: {
          id: 'b-vaccination',
          clinic_id: clinicB.id,
          name: 'Vaccination',
          description: null,
          symptoms: null,
          price: '25.00',
          duration_minutes: 30,
        },
      },
      {
        clinic: {
          id: sunrise.id,
          name: 'Sunrise Pet Clinic',
          description: null,
          address: '18 Nguyen Hue, District 1',
          city: 'Ho Chi Minh City',
          phone: null,
          email: null,
          logo_url: null,
        },
        service: {
          id: 'sunrise-vaccination',
          clinic_id: sunrise.id,
          name: 'Vaccination',
          description: 'Routine vaccination',
          symptoms: null,
          price: '350000.00',
          duration_minutes: 20,
        },
      },
    ]);
  });

  it('filters by city using diacritic-insensitive city matching', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({ id: 'b-vaccination', clinic_id: clinicB.id, name: 'Vaccination', clinic: clinicB }),
      makeService({ id: 'sunrise-vaccination', clinic_id: sunrise.id, name: 'Vaccination', clinic: sunrise }),
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'vaccination', city: 'TP.HCM' }),
    ).resolves.toMatchObject([
      { clinic: { id: sunrise.id }, service: { id: 'sunrise-vaccination' } },
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'vaccination', city: 'Hà Nội' }),
    ).resolves.toEqual([]);
  });

  it('excludes inactive/deleted services and inactive/deleted clinics defensively', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({ id: 'active', clinic_id: sunrise.id, name: 'Vaccination', clinic: sunrise }),
      makeService({ id: 'inactive-service', clinic_id: sunrise.id, name: 'Vaccination', is_active: false, clinic: sunrise }),
      makeService({ id: 'deleted-service', clinic_id: sunrise.id, name: 'Vaccination', deleted_at: deletedAt, clinic: sunrise }),
      makeService({ id: 'inactive-clinic', clinic_id: hiddenClinic.id, name: 'Vaccination', clinic: hiddenClinic }),
    ]);

    const results = await service.searchActiveServices({ keyword: 'vaccination' });

    expect(results.map((item) => item.service.id)).toEqual(['active']);
  });

  it('matches keywords in the service description when the name does not match', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({
        id: 'sunrise-checkup',
        clinic_id: sunrise.id,
        name: 'General Check-up',
        description: 'Routine health check and consultation',
        price: '200000.00',
        clinic: sunrise,
      }),
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'health check' }),
    ).resolves.toMatchObject([
      { clinic: { id: sunrise.id }, service: { id: 'sunrise-checkup' } },
    ]);
  });

  it('matches keywords in the optional service symptoms and returns them', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({
        id: 'sunrise-checkup',
        clinic_id: sunrise.id,
        name: 'General Check-up',
        description: 'Routine health check and consultation',
        symptoms: 'Sốt, nôn, tiêu chảy, bỏ ăn',
        price: '200000.00',
        clinic: sunrise,
      }),
      makeService({
        id: 'sunrise-vaccination',
        clinic_id: sunrise.id,
        name: 'Vaccination',
        description: 'Routine vaccination',
        symptoms: 'Phòng bệnh dại, care, parvo',
        price: '350000.00',
        duration_minutes: 20,
        clinic: sunrise,
      }),
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'tiêu chảy' }),
    ).resolves.toMatchObject([
      {
        clinic: { id: sunrise.id },
        service: {
          id: 'sunrise-checkup',
          symptoms: 'Sốt, nôn, tiêu chảy, bỏ ăn',
        },
      },
    ]);
  });

  it('applies the requested limit', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({ id: 'one', clinic_id: clinicA.id, name: 'Vaccination', clinic: clinicA }),
      makeService({ id: 'two', clinic_id: clinicB.id, name: 'Vaccination', clinic: clinicB }),
    ]);

    const results = await service.searchActiveServices({ keyword: 'vaccination', limit: 1 });

    expect(results).toHaveLength(1);
    expect(results[0].service.id).toBe('one');
  });

  it('returns an empty list without querying when the keyword is blank', async () => {
    await expect(service.searchActiveServices({ keyword: '   ' })).resolves.toEqual([]);
    expect(clinicServices.find).not.toHaveBeenCalled();
  });

  it('treats generic keywords (dịch vụ, bảng giá) as list-all active services, city filtered', async () => {
    clinicServices.find.mockResolvedValue([
      makeService({ id: 'a-general', clinic_id: clinicA.id, name: 'General Check-up', clinic: clinicA }),
      makeService({ id: 'b-vaccination', clinic_id: clinicB.id, name: 'Vaccination', clinic: clinicB }),
      makeService({ id: 'sunrise-grooming', clinic_id: sunrise.id, name: 'Grooming', clinic: sunrise }),
    ]);

    const all = await service.searchActiveServices({ keyword: 'dịch vụ' });
    expect(all.map((item) => item.service.id)).toEqual(['a-general', 'sunrise-grooming', 'b-vaccination']);

    const bangGia = await service.searchActiveServices({ keyword: 'bảng giá' });
    expect(bangGia.map((item) => item.service.id)).toEqual(['a-general', 'sunrise-grooming', 'b-vaccination']);

    const hcm = await service.searchActiveServices({ keyword: 'dịch vụ', city: 'TP.HCM' });
    expect(hcm.map((item) => item.service.id)).toEqual(['sunrise-grooming']);
  });

  it('uses default limit 20 and caps limit at 50', async () => {
    const services = Array.from({ length: 60 }, (_, index) =>
      makeService({
        id: `svc-${String(index).padStart(2, '0')}`,
        clinic_id: clinicA.id,
        name: `Service ${String(index).padStart(2, '0')}`,
        clinic: clinicA,
      }),
    );
    clinicServices.find.mockResolvedValue(services);

    await expect(service.searchActiveServices({ keyword: 'dịch vụ' })).resolves.toHaveLength(20);
    await expect(service.searchActiveServices({ keyword: 'dịch vụ', limit: 35 })).resolves.toHaveLength(35);
    await expect(service.searchActiveServices({ keyword: 'dịch vụ', limit: 100 })).resolves.toHaveLength(50);
  });

  it('matches keywords in the clinic description when the service itself does not match', async () => {
    const skinClinic = makeClinic({
      id: 'clinic-skin',
      name: 'Skin Care Clinic',
      description: 'Chuyên khám và điều trị bệnh da liễu cho chó mèo',
    });
    clinicServices.find.mockResolvedValue([
      makeService({
        id: 'skin-exam',
        clinic_id: skinClinic.id,
        name: 'Examination',
        clinic: skinClinic,
      }),
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'điều trị da liễu' }),
    ).resolves.toMatchObject([
      { clinic: { id: skinClinic.id }, service: { id: 'skin-exam' } },
    ]);

    await expect(
      service.searchActiveServices({ keyword: 'tiêm phòng' }),
    ).resolves.toEqual([]);
  });

  it('propagates repository failures', async () => {
    const error = new Error('database unavailable');
    clinicServices.find.mockRejectedValue(error);

    await expect(service.searchActiveServices({ keyword: 'vaccination' })).rejects.toBe(error);
  });
});
