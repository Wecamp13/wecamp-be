import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AlignMedicalRecordSchema1798243200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE medical_records
        RENAME COLUMN findings TO examination_notes
    `);
    await runner.query(`
      ALTER TABLE medical_records
        RENAME COLUMN treatment TO treatment_notes
    `);
    await runner.query(`
      ALTER TABLE medical_records
        ALTER COLUMN examination_notes DROP NOT NULL,
        ADD COLUMN examined_by uuid,
        ADD COLUMN examined_at timestamptz NOT NULL DEFAULT now()
    `);
    await runner.query(`
      UPDATE medical_records
      SET examined_by = (
        SELECT id FROM users ORDER BY created_at NULLS LAST LIMIT 1
      )
      WHERE examined_by IS NULL
    `);
    await runner.query(`
      ALTER TABLE medical_records
        ALTER COLUMN examined_at DROP DEFAULT,
        ADD CONSTRAINT fk_medical_records_examined_by
          FOREIGN KEY (examined_by) REFERENCES users(id)
    `);
    await runner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM medical_records WHERE examined_by IS NULL) THEN
          ALTER TABLE medical_records ALTER COLUMN examined_by SET NOT NULL;
        END IF;
      END $$;
    `);
    await runner.query(`
      ALTER TABLE diagnoses
        RENAME COLUMN notes TO description
    `);
    await runner.query(`
      ALTER TABLE diagnoses
        ADD COLUMN severity varchar(50),
        ALTER COLUMN name TYPE varchar(255)
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE diagnoses
        ALTER COLUMN name TYPE varchar(200),
        DROP COLUMN severity
    `);
    await runner.query(`
      ALTER TABLE diagnoses
        RENAME COLUMN description TO notes
    `);
    await runner.query(`
      ALTER TABLE medical_records
        DROP CONSTRAINT fk_medical_records_examined_by
    `);
    await runner.query(`
      ALTER TABLE medical_records
        DROP COLUMN examined_at,
        DROP COLUMN examined_by
    `);
    await runner.query(`
      UPDATE medical_records
      SET examination_notes = '' WHERE examination_notes IS NULL
    `);
    await runner.query(`
      ALTER TABLE medical_records
        ALTER COLUMN examination_notes SET NOT NULL
    `);
    await runner.query(`
      ALTER TABLE medical_records
        RENAME COLUMN examination_notes TO findings
    `);
    await runner.query(`
      ALTER TABLE medical_records
        RENAME COLUMN treatment_notes TO treatment
    `);
  }
}
