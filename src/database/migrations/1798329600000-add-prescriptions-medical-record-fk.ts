import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPrescriptionsMedicalRecordFk1798329600000 implements MigrationInterface {
  name = 'AddPrescriptionsMedicalRecordFk1798329600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Fail before adding the FK when prescriptions still point at missing
    // medical records. PostgreSQL would also reject the constraint, but this
    // check says how many rows need fixing. It never changes or deletes them.
    await queryRunner.query(`
      DO $$
      DECLARE
        orphan_count integer;
      BEGIN
        SELECT count(*) INTO orphan_count
        FROM "prescriptions" AS p
        LEFT JOIN "medical_records" AS mr
          ON mr."id" = p."medical_record_id"
        WHERE mr."id" IS NULL;

        IF orphan_count > 0 THEN
          RAISE EXCEPTION
            'Cannot add FK_prescriptions_medical_record_id: % prescription(s) have an orphan medical_record_id', orphan_count;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "prescriptions"
        ADD CONSTRAINT "FK_prescriptions_medical_record_id"
        FOREIGN KEY ("medical_record_id") REFERENCES "medical_records"("id")
        ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "prescriptions"
        DROP CONSTRAINT "FK_prescriptions_medical_record_id"
    `);
  }
}
