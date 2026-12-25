import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePrescriptions1798156800000 implements MigrationInterface {
  name = 'CreatePrescriptions1798156800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // medical_record_id is stored without a foreign key. medical_records does
    // not exist yet. The FK waits for SCRUM-276 after SCRUM-235 lands.
    await queryRunner.query(`
      CREATE TABLE "prescriptions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "medical_record_id" uuid NOT NULL,
        "instructions" text,
        "issued_at" date NOT NULL,
        CONSTRAINT "PK_prescriptions_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_prescriptions_medical_record_id" UNIQUE ("medical_record_id")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "prescriptions"');
  }
}
