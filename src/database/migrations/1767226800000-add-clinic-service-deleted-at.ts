import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClinicServiceDeletedAt1767226800000
  implements MigrationInterface
{
  name = 'AddClinicServiceDeletedAt1767226800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_services"
      ADD COLUMN "deleted_at" TIMESTAMP WITH TIME ZONE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_services"
      DROP COLUMN "deleted_at"
    `);
  }
}
