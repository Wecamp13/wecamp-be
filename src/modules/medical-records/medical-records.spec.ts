import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { QueryFailedError } from 'typeorm';
import type { DataSource } from 'typeorm';
import { CreateDiagnosisDto } from '../diagnoses/dto/create-diagnosis.dto.js';
import { UpdateDiagnosisDto } from '../diagnoses/dto/update-diagnosis.dto.js';
import { CreateRecordDto } from './dto/create-record.dto.js';
import { QueryRecordDto } from './dto/query-record.dto.js';
import { UpdateRecordDto } from './dto/update-record.dto.js';
import { MedicalRecordsService } from './medical-records.service.js';

const i18n = { t: (key: string) => key } as unknown as I18nService;
const admin = { sub: 'admin', roles: ['ADMIN'] };
const customer = { sub: 'owner', roles: ['CUSTOMER'] };
const staff = { sub: 'staff', roles: ['CLINIC_ADMIN'] };

const appointment = {
  id: 'appt-1',
  pet_id: 'pet-1',
  clinic_id: 'clinic-1',
  appointment_date: '2026-01-01T10:00:00.000Z',
  status: 'COMPLETED',
};

const record = {
  id: 'rec-1',
  appointment_id: 'appt-1',
  examined_by: 'staff',
  examination_notes: 'Check-up',
  treatment_notes: null,
  examined_at: new Date('2026-01-01T10:30:00.000Z'),
  created_at: new Date('2026-01-01T10:30:00.000Z'),
  updated_at: new Date('2026-01-01T10:30:00.000Z'),
};

function appointmentQuery() {
  return {
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    setLock: vi.fn().mockReturnThis(),
    innerJoinAndMapOne: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getOne: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };
}

function visitRow() {
  return {
    ...appointment,
    pet: { id: 'pet-1', name: 'Rex', species: 'DOG' },
    clinic: { id: 'clinic-1', name: 'Downtown' },
    record,
  };
}

function setup(visit: object | null = null) {
  const query = appointmentQuery();
  query.getOne.mockResolvedValue(visit);
  const manager = {
    createQueryBuilder: () => query,
    update: vi.fn(),
    delete: vi.fn(),
    findOneBy: vi.fn().mockResolvedValue({ medical_record_id: 'parent' }),
  };
  const db = {
    manager,
    transaction: (run: (m: typeof manager) => unknown) => run(manager),
  };
  return {
    service: new MedicalRecordsService(db as unknown as DataSource, i18n),
    manager,
    query,
  };
}

function listHarness(rows: Array<ReturnType<typeof visitRow>>) {
  const query = appointmentQuery();
  query.getMany.mockResolvedValue(rows);
  query.getManyAndCount.mockResolvedValue([rows, rows.length]);
  const manager = { createQueryBuilder: vi.fn(() => query) };
  const db = { manager, transaction: vi.fn() };
  return {
    service: new MedicalRecordsService(db as unknown as DataSource, i18n),
    query,
  };
}

function createHarness(options: { duplicate?: boolean } = {}) {
  const visitQuery = appointmentQuery();
  visitQuery.getOne.mockResolvedValue(appointment);
  const detailQuery = appointmentQuery();
  detailQuery.getOne.mockResolvedValue(visitRow());

  const savedDiagnoses: Array<Record<string, unknown>> = [];
  const manager = {
    createQueryBuilder: vi.fn(() =>
      visitQuery.getOne.mock.calls.length > 0 ? detailQuery : visitQuery,
    ),
    create: vi.fn((_entity: unknown, values: Record<string, unknown>) => ({
      ...values,
    })),
    save: vi.fn(async (value: unknown) => {
      if (Array.isArray(value)) {
        const saved = value.map((item, index) => ({
          id: `diag-${index + 1}`,
          ...(item as Record<string, unknown>),
        }));
        savedDiagnoses.push(...saved);
        return saved;
      }
      if (options.duplicate) {
        const driverError = Object.assign(new Error('duplicate key'), {
          code: '23505',
        });
        throw new QueryFailedError(
          'INSERT INTO medical_records',
          [],
          driverError,
        );
      }
      return { ...record, ...(value as Record<string, unknown>) };
    }),
    findOne: vi.fn(async () => ({
      ...record,
      examiner: { id: 'staff', full_name: 'Staff' },
      diagnoses: savedDiagnoses,
      appointment: {
        ...appointment,
        pet: { id: 'pet-1', name: 'Rex', species: 'DOG' },
        clinic: { id: 'clinic-1', name: 'Downtown' },
      },
    })),
    find: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const db = {
    manager,
    transaction: (run: (m: typeof manager) => unknown) => run(manager),
  };
  return {
    service: new MedicalRecordsService(db as unknown as DataSource, i18n),
    manager,
    visitQuery,
    detailQuery,
  };
}

describe('Medical record permissions and relationships', () => {
  it('checks ownership and the requester for customer reads', async () => {
    const { service, query } = setup();
    await expect(service.byAppointment(customer, 'visit')).rejects.toThrow(
      NotFoundException,
    );
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining(
        'pet.owner_user_id = :actor AND a.requested_by = :actor',
      ),
      { actor: 'owner' },
    );
  });

  it('prevents customer writes even when called directly', async () => {
    const { service } = setup();
    await expect(
      service.create(customer, 'visit', { examination_notes: 'ok' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it.each(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'])(
    'rejects %s appointments',
    async (status) => {
      const { service } = setup({ status });
      await expect(
        service.create(staff, 'visit', { examination_notes: 'ok' }),
      ).rejects.toThrow(ConflictException);
    },
  );

  it('checks the actual diagnosis parent before deletion', async () => {
    const { service, manager, query } = setup();
    await expect(service.deleteDiagnosis(staff, 'diagnosis')).rejects.toThrow(
      NotFoundException,
    );
    expect(query.andWhere).toHaveBeenCalledWith('r.id = :id', {
      id: 'parent',
    });
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('does not allow a multi-role user to edit through customer ownership', async () => {
    const { service, manager, query } = setup();
    await expect(
      service.update(
        { sub: 'owner', roles: ['CUSTOMER', 'CLINIC_ADMIN'] },
        'record',
        { examination_notes: 'changed' },
      ),
    ).rejects.toThrow(NotFoundException);
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining('clinic_admins'),
      { actor: 'owner' },
    );
    expect(query.where.mock.calls[0][0]).not.toContain('owner_user_id');
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('returns only a stable, minimal Dashboard projection in customer scope', async () => {
    const row = visitRow();
    const { service, query } = listHarness([row]);

    await expect(service.recentForDashboard(customer, 5)).resolves.toEqual([
      {
        id: 'rec-1',
        appointment_id: 'appt-1',
        pet_id: 'pet-1',
        pet_name: 'Rex',
        clinic_id: 'clinic-1',
        clinic_name: 'Downtown',
        appointment_date: '2026-01-01T10:00:00.000Z',
        examined_at: new Date('2026-01-01T10:30:00.000Z'),
      },
    ]);

    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining(
        'pet.owner_user_id = :actor AND a.requested_by = :actor',
      ),
      { actor: 'owner' },
    );
    expect(query.orderBy).toHaveBeenCalledWith('r.examined_at', 'DESC');
    expect(query.addOrderBy).toHaveBeenCalledWith('r.id', 'DESC');
    expect(query.take).toHaveBeenCalledWith(5);
    expect(query.addSelect).toHaveBeenCalledWith('pet');
    expect(query.addSelect).toHaveBeenCalledWith('clinic');
  });
});

describe('MedicalRecordsService list and scoping', () => {
  it('lets ADMIN list all records with filters, sorting and pagination', async () => {
    const { service, query } = listHarness([visitRow()]);
    const result = await service.list(admin, {
      page: 2,
      limit: 5,
      pet_id: 'pet-1',
      clinic_id: 'clinic-1',
      sort_by: 'created_at',
      sort_order: 'DESC',
    } as QueryRecordDto);

    expect(query.where).toHaveBeenCalledWith('1 = 1');
    expect(query.andWhere).toHaveBeenCalledWith('a.pet_id = :pet_id', {
      pet_id: 'pet-1',
    });
    expect(query.andWhere).toHaveBeenCalledWith('a.clinic_id = :clinic_id', {
      clinic_id: 'clinic-1',
    });
    expect(query.orderBy).toHaveBeenCalledWith('r.created_at', 'DESC');
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.take).toHaveBeenCalledWith(5);
    expect(result.meta).toEqual({
      page: 2,
      limit: 5,
      total: 1,
      total_pages: 1,
    });
    expect(result.items[0]).toMatchObject({
      id: record.id,
      appointment_id: appointment.id,
      pet_id: appointment.pet_id,
      clinic_id: appointment.clinic_id,
      examination_notes: record.examination_notes,
    });
  });

  it('returns every record when limit is -1', async () => {
    const { service, query } = listHarness([visitRow(), visitRow()]);
    const result = await service.list(admin, {
      page: 1,
      limit: -1,
    } as QueryRecordDto);

    expect(query.skip).not.toHaveBeenCalled();
    expect(query.take).not.toHaveBeenCalled();
    expect(result.meta).toEqual({
      page: 1,
      limit: -1,
      total: 2,
      total_pages: 1,
    });
  });

  it('rejects invalid sort fields and orders', async () => {
    const field = listHarness([]);
    await expect(
      field.service.list(admin, {
        page: 1,
        limit: 20,
        sort_by: 'password',
      } as QueryRecordDto),
    ).rejects.toThrow(BadRequestException);

    const order = listHarness([]);
    await expect(
      order.service.list(admin, {
        page: 1,
        limit: 20,
        sort_order: 'SIDEWAYS',
      } as QueryRecordDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('scopes CLINIC_ADMIN through clinic_admins', async () => {
    const { service, query } = listHarness([]);
    await service.list(staff, { page: 1, limit: 20 } as QueryRecordDto);
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining('clinic_admins'),
      { actor: staff.sub },
    );
    expect(query.where.mock.calls[0][0]).not.toContain('owner_user_id');
  });

  it('scopes CUSTOMER reads to own requested appointments', async () => {
    const { service, query } = listHarness([]);
    await service.list(customer, { page: 1, limit: 20 } as QueryRecordDto);
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining(
        'pet.owner_user_id = :actor AND a.requested_by = :actor',
      ),
      { actor: customer.sub },
    );
  });

  it.each([[], ['PUBLIC']] as string[][])(
    'rejects callers without a read scope (%j)',
    async (roles) => {
      const { service, query } = listHarness([]);
      await expect(
        service.list(
          { sub: 'user', roles } as never,
          { page: 1, limit: 20 } as QueryRecordDto,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(query.getManyAndCount).not.toHaveBeenCalled();
    },
  );
});

describe('MedicalRecordsService create', () => {
  it('creates a record for a completed appointment with nested diagnoses', async () => {
    const { service, manager } = createHarness();
    const result = await service.create(staff, appointment.id, {
      examination_notes: 'Check-up',
      diagnoses: [{ name: 'Dental plaque', severity: 'MILD' }],
    });

    expect(manager.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        appointment_id: appointment.id,
        examined_by: staff.sub,
        examination_notes: 'Check-up',
        treatment_notes: null,
        examined_at: expect.any(Date),
      }),
    );
    expect(manager.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        medical_record_id: record.id,
        name: 'Dental plaque',
        description: null,
        severity: 'MILD',
      }),
    );
    expect(manager.save).toHaveBeenCalledTimes(2);
    expect(result.id).toBe(record.id);
    expect(result.diagnoses).toEqual([
      {
        id: 'diag-1',
        medical_record_id: record.id,
        name: 'Dental plaque',
        description: null,
        severity: 'MILD',
      },
    ]);
  });

  it('derives appointment_id from the route and ignores a client override', async () => {
    const { service, manager } = createHarness();
    await service.create(staff, appointment.id, {
      appointment_id: 'other-appointment',
      examination_notes: 'Check-up',
    } as unknown as CreateRecordDto);
    expect(manager.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ appointment_id: appointment.id }),
    );
  });

  it('rejects a duplicate record without creating nested diagnoses', async () => {
    const { service, manager } = createHarness({ duplicate: true });
    await expect(
      service.create(staff, appointment.id, {
        examination_notes: 'Check-up',
        diagnoses: [{ name: 'Dental plaque' }],
      }),
    ).rejects.toThrow(ConflictException);
    expect(manager.save).toHaveBeenCalledTimes(1);
  });
});

describe('Medical record validation', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  it.each([
    [CreateRecordDto, { examination_notes: '  ' }],
    [UpdateRecordDto, { examination_notes: null }],
    [CreateDiagnosisDto, { name: 'x'.repeat(201) }],
    [UpdateDiagnosisDto, { name: null }],
    [QueryRecordDto, { limit: 101 }],
    [QueryRecordDto, { pet_id: 'invalid' }],
  ] as const)('rejects invalid %p', async (metatype, input) => {
    await expect(
      pipe.transform(input, { type: 'body', metatype }),
    ).rejects.toThrow(BadRequestException);
  });

  it('strips appointment_id and accepts clearing treatment_notes', async () => {
    const body = await pipe.transform(
      { appointment_id: 'other', treatment_notes: null },
      { type: 'body', metatype: UpdateRecordDto },
    );
    expect(body).toEqual({ treatment_notes: null });
  });

  it('accepts clearing optional diagnosis fields', async () => {
    const body = await pipe.transform(
      { description: null, severity: null },
      { type: 'body', metatype: UpdateDiagnosisDto },
    );
    expect(body).toEqual({ description: null, severity: null });
  });
});
