import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClinicServiceSymptoms1798502400000
  implements MigrationInterface
{
  name = 'AddClinicServiceSymptoms1798502400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_services"
      ADD COLUMN "symptoms" text
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_services"
      DROP COLUMN "symptoms"
    `);
  }
}
