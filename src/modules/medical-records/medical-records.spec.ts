import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { MedicalRecordsService } from './medical-records.service.js';
import {
  CreateDiagnosisDto,
  CreateRecordDto,
  EditRecordDto,
  EditDiagnosisDto,
  RecordQueryDto,
} from './medical-records.dto.js';

const customer = { sub: 'owner', roles: ['CUSTOMER'] };
const staff = { sub: 'staff', roles: ['CLINIC_ADMIN'] };
function setup(visit: object | null = null) {
  const query = {
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    setLock: vi.fn().mockReturnThis(),
    innerJoinAndMapOne: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(visit),
  };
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
    service: new MedicalRecordsService(db as unknown as DataSource),
    manager,
    query,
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
      service.create(customer, 'visit', { findings: 'ok' }),
    ).rejects.toThrow(ForbiddenException);
  });
  it.each(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'])(
    'rejects %s appointments',
    async (status) => {
      const { service } = setup({ status });
      await expect(
        service.create(staff, 'visit', { findings: 'ok' }),
      ).rejects.toThrow(ConflictException);
    },
  );
  it('checks the actual diagnosis parent before deletion', async () => {
    const { service, manager, query } = setup();
    await expect(service.deleteDiagnosis(staff, 'diagnosis')).rejects.toThrow(
      NotFoundException,
    );
    expect(query.andWhere).toHaveBeenCalledWith('r.id = :id', { id: 'parent' });
    expect(manager.delete).not.toHaveBeenCalled();
  });
  it('does not allow a multi-role user to edit through customer ownership', async () => {
    const { service, manager, query } = setup();
    await expect(
      service.update(
        { sub: 'owner', roles: ['CUSTOMER', 'CLINIC_ADMIN'] },
        'record',
        { findings: 'changed' },
      ),
    ).rejects.toThrow(NotFoundException);
    expect(query.where).toHaveBeenCalledWith(
      expect.stringContaining('clinic_admins'),
      { actor: 'owner' },
    );
    expect(query.where.mock.calls[0][0]).not.toContain('owner_user_id');
    expect(manager.update).not.toHaveBeenCalled();
  });
});

describe('Medical record validation', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  it.each([
    [CreateRecordDto, { findings: '  ' }],
    [EditRecordDto, { findings: null }],
    [CreateDiagnosisDto, { name: 'x'.repeat(201) }],
    [EditDiagnosisDto, { name: null }],
    [RecordQueryDto, { limit: 101 }],
    [RecordQueryDto, { pet_id: 'invalid' }],
  ] as const)('rejects invalid %p', async (metatype, input) => {
    await expect(
      pipe.transform(input, { type: 'body', metatype }),
    ).rejects.toThrow(BadRequestException);
  });
  it('does not allow an appointment reassignment and accepts clearing treatment', async () => {
    const body = await pipe.transform(
      { appointment_id: 'other', treatment: null },
      { type: 'body', metatype: EditRecordDto },
    );
    expect(body).toEqual({ treatment: null });
  });
});
