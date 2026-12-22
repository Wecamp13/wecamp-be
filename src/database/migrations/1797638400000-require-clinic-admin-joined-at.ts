import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RequireClinicAdminJoinedAt1797638400000
  implements MigrationInterface
{
  name = 'RequireClinicAdminJoinedAt1797638400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "clinic_admins"
      SET "joined_at" = now()
      WHERE "joined_at" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "clinic_admins"
      ALTER COLUMN "joined_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE "clinic_admins"
      ALTER COLUMN "joined_at" SET NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_admins"
      ALTER COLUMN "joined_at" DROP NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "clinic_admins"
      ALTER COLUMN "joined_at" DROP DEFAULT
    `);
  }
}
