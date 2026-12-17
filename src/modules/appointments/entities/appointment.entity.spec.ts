import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { AppointmentStatusEnum } from '../enums/appointment-status.enum.js';
import { AppointmentEntity } from './appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './appointment-status-history.entity.js';

const storage = getMetadataArgsStorage();

function indexesOf(target: object) {
  return storage.indices.filter((index) => index.target === target);
}

function columnOf(target: object, name: string) {
  return storage.columns.find(
    (column) => column.target === target && column.propertyName === name,
  );
}

describe('Appointment schema', () => {
  it('maps to the ERD table names', () => {
    const tables = storage.tables.map((table) => [table.target, table.name]);
    expect(tables).toContainEqual([AppointmentEntity, 'appointments']);
    expect(tables).toContainEqual([
      AppointmentStatusHistoryEntity,
      'appointment_status_histories',
    ]);
  });

  it('defaults status to PENDING', () => {
    expect(columnOf(AppointmentEntity, 'status')?.options.default).toBe(
      AppointmentStatusEnum.PENDING,
    );
  });

  it('blocks duplicate active bookings with a partial unique index', () => {
    const unique = indexesOf(AppointmentEntity).find(
      (index) => index.name === 'UQ_appointments_active_pet_clinic_date',
    );
    expect(unique?.unique).toBe(true);
    expect(unique?.columns).toEqual([
      'pet_id',
      'clinic_id',
      'appointment_date',
    ]);
    expect(unique?.where).toBe(`"status" IN ('PENDING', 'CONFIRMED')`);
  });

  it('indexes the columns used by list queries', () => {
    const names = indexesOf(AppointmentEntity).map((index) => index.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'IDX_appointments_clinic_id_status',
        'IDX_appointments_requested_by',
        'IDX_appointments_appointment_date',
      ]),
    );
  });

  it('keeps clinic_service_id and old_status nullable', () => {
    expect(
      columnOf(AppointmentEntity, 'clinic_service_id')?.options.nullable,
    ).toBe(true);
    expect(
      columnOf(AppointmentStatusHistoryEntity, 'old_status')?.options.nullable,
    ).toBe(true);
  });
});
