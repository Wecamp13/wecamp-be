import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { PrescriptionItemEntity } from './prescription-item.entity.js';
import { PrescriptionEntity } from './prescription.entity.js';

const storage = getMetadataArgsStorage();

function columnsOf(target: object) {
  return storage.columns.filter((column) => column.target === target);
}

function optionsOf(target: object, name: string) {
  return columnsOf(target).find((column) => column.propertyName === name)
    ?.options;
}

function indexesOf(target: object) {
  return storage.indices.filter((index) => index.target === target);
}

describe('Prescription schema', () => {
  it('maps to the ERD table names', () => {
    const tables = storage.tables.map((table) => [table.target, table.name]);
    expect(tables).toContainEqual([PrescriptionEntity, 'prescriptions']);
    expect(tables).toContainEqual([
      PrescriptionItemEntity,
      'prescription_items',
    ]);
  });

  it('keeps exactly the ERD prescription columns and does not extend BaseEntity', () => {
    expect(
      columnsOf(PrescriptionEntity)
        .map((column) => column.propertyName)
        .sort(),
    ).toEqual(['id', 'instructions', 'issued_at', 'medical_record_id']);
    expect(Object.getPrototypeOf(PrescriptionEntity)).toBe(Function.prototype);
  });

  it('keeps exactly the ERD prescription item columns and does not extend BaseEntity', () => {
    expect(
      columnsOf(PrescriptionItemEntity)
        .map((column) => column.propertyName)
        .sort(),
    ).toEqual([
      'dosage',
      'duration_days',
      'frequency',
      'id',
      'instructions',
      'medication_name',
      'prescription_id',
    ]);
    expect(Object.getPrototypeOf(PrescriptionItemEntity)).toBe(
      Function.prototype,
    );
  });

  it('uses the ERD column types and nullability', () => {
    expect(optionsOf(PrescriptionEntity, 'medical_record_id')).toMatchObject({
      type: 'uuid',
    });
    expect(optionsOf(PrescriptionEntity, 'instructions')).toMatchObject({
      type: 'text',
      nullable: true,
    });
    expect(optionsOf(PrescriptionEntity, 'issued_at')?.type).toBe('date');
    expect(optionsOf(PrescriptionItemEntity, 'prescription_id')?.type).toBe(
      'uuid',
    );
    expect(optionsOf(PrescriptionItemEntity, 'medication_name')?.type).toBe(
      'varchar',
    );
    expect(optionsOf(PrescriptionItemEntity, 'dosage')?.type).toBe('varchar');
    expect(optionsOf(PrescriptionItemEntity, 'frequency')?.type).toBe(
      'varchar',
    );
    expect(optionsOf(PrescriptionItemEntity, 'duration_days')?.type).toBe(
      'integer',
    );
    expect(optionsOf(PrescriptionItemEntity, 'instructions')).toMatchObject({
      type: 'text',
      nullable: true,
    });
  });

  it('enforces one prescription per medical record without a medical_records FK', () => {
    const unique = indexesOf(PrescriptionEntity).find(
      (index) => index.name === 'UQ_prescriptions_medical_record_id',
    );
    expect(unique?.unique).toBe(true);
    expect(unique?.columns).toEqual(['medical_record_id']);
    expect(
      storage.relations.filter(
        (relation) => relation.target === PrescriptionEntity,
      ),
    ).toHaveLength(1);
    expect(
      storage.joinColumns.find((join) => join.target === PrescriptionEntity),
    ).toBeUndefined();
  });

  it('links items to prescriptions with an index, FK cascade and duration check', () => {
    const index = indexesOf(PrescriptionItemEntity).find(
      (item) => item.name === 'IDX_prescription_items_prescription_id',
    );
    expect(index?.columns).toEqual(['prescription_id']);

    const relation = storage.relations.find(
      (item) => item.target === PrescriptionItemEntity,
    );
    expect(relation).toBeDefined();
    expect((relation!.type as () => unknown)()).toBe(PrescriptionEntity);
    expect(relation!.options.onDelete).toBe('CASCADE');
    expect(
      storage.joinColumns.find((join) => join.target === PrescriptionItemEntity)
        ?.name,
    ).toBe('prescription_id');

    const check = storage.checks.find(
      (item) => item.target === PrescriptionItemEntity,
    );
    expect(check?.name).toBe('CHK_prescription_items_duration_days_positive');
    expect(check?.expression).toBe('"duration_days" > 0');
  });
});
