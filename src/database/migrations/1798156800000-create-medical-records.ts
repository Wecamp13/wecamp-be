import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateMedicalRecords1798156800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE medical_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 appointment_id uuid NOT NULL UNIQUE REFERENCES appointments(id),
 findings text NOT NULL, treatment text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
)`);
    await runner.query(`CREATE TABLE diagnoses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 medical_record_id uuid NOT NULL REFERENCES medical_records(id),
 name varchar(200) NOT NULL, notes text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
)`);
    await runner.query(
      'CREATE INDEX idx_diagnoses_record ON diagnoses(medical_record_id)',
    );
    await runner.query(
      'ALTER TABLE vaccination_records ADD CONSTRAINT fk_vaccination_medical_record FOREIGN KEY (medical_record_id) REFERENCES medical_records(id)',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE vaccination_records DROP CONSTRAINT fk_vaccination_medical_record',
    );
    await runner.query('DROP TABLE diagnoses');
    await runner.query('DROP TABLE medical_records');
  }
}
