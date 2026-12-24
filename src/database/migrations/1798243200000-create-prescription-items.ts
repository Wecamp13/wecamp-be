import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePrescriptionItems1798243200000 implements MigrationInterface {
  name = 'CreatePrescriptionItems1798243200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "prescription_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "prescription_id" uuid NOT NULL,
        "medication_name" character varying NOT NULL,
        "dosage" character varying NOT NULL,
        "frequency" character varying NOT NULL,
        "duration_days" integer NOT NULL,
        "instructions" text,
        CONSTRAINT "PK_prescription_items_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_prescription_items_prescription_id"
          FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id")
          ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "CHK_prescription_items_duration_days_positive"
          CHECK ("duration_days" > 0)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_prescription_items_prescription_id"
      ON "prescription_items" ("prescription_id")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "prescription_items"');
  }
}
