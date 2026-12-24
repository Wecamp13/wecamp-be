import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVaccinationRecords1798070400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      "CREATE TYPE vaccination_source AS ENUM ('SELF_REPORTED','CLINIC_RECORDED','ADMIN_RECORDED')",
    );
    await runner.query(`
 CREATE TABLE vaccination_records (
   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   pet_id uuid NOT NULL REFERENCES pets(id),
   recorded_by_clinic_id uuid REFERENCES clinics(id),
   created_by_user_id uuid NOT NULL REFERENCES users(id),
   source vaccination_source NOT NULL,
   medical_record_id uuid,
   administering_clinic_name varchar,
   vaccine_name varchar NOT NULL,
   administered_at date NOT NULL,
   next_due_at date,
   batch_number varchar,
   notes text,
   created_at timestamptz NOT NULL DEFAULT now(),
   updated_at timestamptz NOT NULL DEFAULT now(),
   deleted_at timestamptz
 )`);
    await runner.query(
      'CREATE INDEX idx_vaccinations_pet_id ON vaccination_records (pet_id)',
    );
    await runner.query(
      'CREATE INDEX idx_vaccinations_recorded_by_clinic_id ON vaccination_records (recorded_by_clinic_id)',
    );
    await runner.query(
      'CREATE INDEX idx_vaccinations_administered_at ON vaccination_records (administered_at)',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE vaccination_records');
    await runner.query('DROP TYPE vaccination_source');
  }
}
