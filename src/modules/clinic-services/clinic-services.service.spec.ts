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
  const clinic = Object.assign(new ClinicEntity(), { id: clinicId });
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
    find: vi.fn<Repository<ClinicServiceEntity>['find']>(),
  };
  const i18n = { t: vi.fn((key: string) => key) };
  let service: ClinicServicesService;

  beforeEach(async () => {
    vi.clearAllMocks();
    clinics.findOneBy.mockResolvedValue(clinic);
    clinicServices.find.mockResolvedValue([activeService]);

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
    await expect(service.findActiveByClinic(clinicId)).resolves.toEqual([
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
    ]);

    expect(clinics.findOneBy).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
    expect(clinicServices.find).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true },
      order: { created_at: 'ASC', id: 'ASC' },
    });
  });

  it('returns an empty list when the clinic exists but has no active services', async () => {
    clinicServices.find.mockResolvedValue([]);

    await expect(service.findActiveByClinic(clinicId)).resolves.toEqual([]);
  });

  it('returns not found without querying services when the clinic does not exist', async () => {
    clinics.findOneBy.mockResolvedValue(null);

    await expect(service.findActiveByClinic(clinicId)).rejects.toMatchObject({
      status: 404,
      response: {
        statusCode: 404,
        message: 'errors.clinic_services.clinic_not_found',
        error: 'Not Found',
      },
    });
    expect(clinicServices.find).not.toHaveBeenCalled();
  });

  it('propagates repository failures for Nest to return as a server error', async () => {
    const error = new Error('database unavailable');
    clinics.findOneBy.mockRejectedValue(error);

    await expect(service.findActiveByClinic(clinicId)).rejects.toBe(error);
  });
});
