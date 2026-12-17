import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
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
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  const clinics = {
    findOneBy: vi.fn<Repository<ClinicEntity>['findOneBy']>(),
  };
  const clinicServices = {
    findAndCount: vi.fn<Repository<ClinicServiceEntity>['findAndCount']>(),
    find: vi.fn<Repository<ClinicServiceEntity>['find']>(),
    findOneBy: vi.fn<Repository<ClinicServiceEntity>['findOneBy']>(),
  };
  const i18n = { t: vi.fn((key: string) => key) };
  let service: ClinicServicesService;

  beforeEach(async () => {
    vi.clearAllMocks();
    clinics.findOneBy.mockResolvedValue(clinic);
    clinicServices.findAndCount.mockResolvedValue([[activeService], 1]);
    clinicServices.find.mockResolvedValue([activeService]);
    clinicServices.findOneBy.mockResolvedValue(activeService);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ClinicServicesService,
        { provide: getRepositoryToken(ClinicEntity), useValue: clinics },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: clinicServices,
        },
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
      where: { clinic_id: clinicId, is_active: true },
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

  it('uses the requested page and limit when querying clinic services', async () => {
    clinicServices.findAndCount.mockResolvedValue([[activeService], 21]);

    await expect(
      service.findActiveByClinic(clinicId, { page: 2, limit: 10 }),
    ).resolves.toMatchObject({
      items: [{ id: activeService.id }],
      meta: { page: 2, limit: 10, total: 21, total_pages: 3 },
    });

    expect(clinicServices.findAndCount).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true },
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
    clinicServices.findOneBy.mockResolvedValue(
      Object.assign(new ClinicServiceEntity(), activeService, {
        is_active: false,
      }),
    );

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
});
