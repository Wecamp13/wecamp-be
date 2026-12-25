import { describe, expect, it } from 'vitest';
import { AddPrescriptionsMedicalRecordFk1798329600000 } from './1798329600000-add-prescriptions-medical-record-fk.js';

function createQueryRunner() {
  const queries: string[] = [];
  return {
    queries,
    queryRunner: {
      query: async (sql: string) => {
        queries.push(sql);
      },
    },
  };
}

describe('prescriptions medical_record_id foreign key migration', () => {
  it('fails on orphan medical_record_id values and adds a restricted unique-preserving FK', async () => {
    const { queries, queryRunner } = createQueryRunner();
    const migration = new AddPrescriptionsMedicalRecordFk1798329600000();

    await migration.up(queryRunner as never);

    const sql = queries.join('\n');
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('LEFT JOIN "medical_records"');
    expect(sql).toContain('FK_prescriptions_medical_record_id');
    expect(sql).toContain('REFERENCES "medical_records"("id")');
    expect(sql).toContain('ON DELETE RESTRICT');
    expect(sql).not.toContain(
      'DROP CONSTRAINT "UQ_prescriptions_medical_record_id"',
    );
    expect(sql).not.toContain(
      'DROP INDEX "UQ_prescriptions_medical_record_id"',
    );
  });

  it('is reversible by dropping only the medical_record_id foreign key', async () => {
    const { queries, queryRunner } = createQueryRunner();
    const migration = new AddPrescriptionsMedicalRecordFk1798329600000();

    await migration.down(queryRunner as never);

    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain(
      'DROP CONSTRAINT "FK_prescriptions_medical_record_id"',
    );
    expect(queries[0]).not.toContain('UQ_prescriptions_medical_record_id');
  });
});
