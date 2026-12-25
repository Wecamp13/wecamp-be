import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { I18nService } from 'nestjs-i18n';
import { DataSource } from 'typeorm';
import { MedicalRecordsService } from '../medical-records/medical-records.service.js';
import { DiagnosesService } from './diagnoses.service.js';
import { DiagnosisEntity } from './entities/diagnosis.entity.js';
import type { CreateDiagnosisDto } from './dto/create-diagnosis.dto.js';
import type { UpdateDiagnosisDto } from './dto/update-diagnosis.dto.js';

const i18n = { t: (key: string) => key } as unknown as I18nService;
const clinicAdmin = { sub: 'staff', roles: ['CLINIC_ADMIN'] };
const customer = { sub: 'owner', roles: ['CUSTOMER'] };
const recordId = 'rec-1';

function authorizedRow() {
  return {
    id: 'appt-1',
    pet_id: 'pet-1',
    clinic_id: 'clinic-1',
    appointment_date: '2026-01-01T10:00:00.000Z',
    status: 'COMPLETED',
    record: { id: recordId },
    pet: { id: 'pet-1', name: 'Rex', species: 'DOG' },
    clinic: { id: 'clinic-1', name: 'Downtown' },
  };
}

function setup(options: { authorized?: boolean } = {}) {
  const { authorized = true } = options;
  const query = {
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    setLock: vi.fn().mockReturnThis(),
    innerJoinAndMapOne: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(authorized ? authorizedRow() : null),
  };
  const manager = {
    createQueryBuilder: vi.fn(() => query),
    find: vi.fn().mockResolvedValue([]),
    findOneBy: vi.fn().mockResolvedValue({
      id: 'diag-1',
      medical_record_id: recordId,
      name: 'Old',
      description: 'old description',
      severity: 'MILD',
    }),
    create: vi.fn((_entity: unknown, values: Record<string, unknown>) => ({
      ...values,
    })),
    save: vi.fn(async (value: Record<string, unknown>) => ({
      id: 'diag-1',
      ...value,
    })),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const db = {
    manager,
    transaction: (run: (m: typeof manager) => unknown) => run(manager),
  };
  return {
    service: new DiagnosesService(
      new MedicalRecordsService(db as unknown as DataSource, i18n),
    ),
    manager,
    query,
  };
}

describe('DiagnosesService', () => {
  let service: DiagnosesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiagnosesService,
        {
          provide: MedicalRecordsService,
          useValue: {
            diagnoses: vi.fn(),
            addDiagnosis: vi.fn(),
            updateDiagnosis: vi.fn(),
            deleteDiagnosis: vi.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<DiagnosesService>(DiagnosesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('DiagnosesService authorization and CRUD', () => {
  it('lists diagnoses only after checking parent record access', async () => {
    const { service, manager, query } = setup();
    manager.find.mockResolvedValue([
      {
        id: 'diag-1',
        medical_record_id: recordId,
        name: 'Dental plaque',
        description: null,
        severity: 'MILD',
      },
    ]);

    const result = await service.findAll(customer, recordId);

    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining(
        'pet.owner_user_id = :actor AND a.requested_by = :actor',
      ),
      { actor: customer.sub },
    );
    expect(query.andWhere).toHaveBeenCalledWith('r.id = :id', { id: recordId });
    expect(manager.find).toHaveBeenCalledWith(DiagnosisEntity, {
      where: { medical_record_id: recordId },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      {
        id: 'diag-1',
        medical_record_id: recordId,
        name: 'Dental plaque',
        description: null,
        severity: 'MILD',
      },
    ]);
  });

  it('derives medical_record_id from the route when creating a diagnosis', async () => {
    const { service, manager } = setup();
    const result = await service.create(clinicAdmin, recordId, {
      medical_record_id: 'other-record',
      name: 'Dermatitis',
      severity: 'MODERATE',
    } as unknown as CreateDiagnosisDto);

    expect(manager.create).toHaveBeenCalledWith(
      DiagnosisEntity,
      expect.objectContaining({
        medical_record_id: recordId,
        name: 'Dermatitis',
        description: null,
        severity: 'MODERATE',
      }),
    );
    expect(manager.save).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      id: 'diag-1',
      medical_record_id: recordId,
      name: 'Dermatitis',
      description: null,
      severity: 'MODERATE',
    });
  });

  it('prevents customers from creating diagnoses even for accessible records', async () => {
    const { service, manager } = setup();
    await expect(
      service.create(customer, recordId, { name: 'Dermatitis' }),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('updates only diagnosis fields and never the parent record', async () => {
    const { service, manager } = setup();
    const result = await service.update(clinicAdmin, 'diag-1', {
      name: 'New',
      description: null,
      medical_record_id: 'other-record',
    } as unknown as UpdateDiagnosisDto);

    expect(manager.update).toHaveBeenCalledWith(
      DiagnosisEntity,
      { id: 'diag-1' },
      { name: 'New', description: null },
    );
    expect(result).toMatchObject({
      id: 'diag-1',
      medical_record_id: recordId,
      name: 'New',
      description: null,
      severity: 'MILD',
    });
  });

  it('rejects an update without editable fields', async () => {
    const { service, manager } = setup();
    await expect(service.update(clinicAdmin, 'diag-1', {})).rejects.toThrow(
      BadRequestException,
    );
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('rejects updating a diagnosis when its parent is outside the scope', async () => {
    const { service, manager, query } = setup({ authorized: false });
    await expect(
      service.update(clinicAdmin, 'diag-1', { name: 'New' }),
    ).rejects.toThrow();
    expect(query.andWhere).toHaveBeenCalledWith('r.id = :id', {
      id: recordId,
    });
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('rejects deleting a diagnosis when its parent is outside the scope', async () => {
    const { service, manager, query } = setup({ authorized: false });
    await expect(service.remove(clinicAdmin, 'diag-1')).rejects.toThrow();
    expect(query.andWhere).toHaveBeenCalledWith('r.id = :id', {
      id: recordId,
    });
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('deletes a diagnosis after verifying parent access', async () => {
    const { service, manager } = setup();
    await service.remove(clinicAdmin, 'diag-1');
    expect(manager.delete).toHaveBeenCalledWith(DiagnosisEntity, {
      id: 'diag-1',
    });
  });
});
