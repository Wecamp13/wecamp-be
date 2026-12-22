import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateClinicAdmins1767226200000 implements MigrationInterface {
  name = 'CreateClinicAdmins1767226200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "clinic_admins" (
        "user_id" uuid NOT NULL,
        "clinic_id" uuid NOT NULL,
        "joined_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_clinic_admins_user_id_clinic_id"
          PRIMARY KEY ("user_id", "clinic_id"),
        CONSTRAINT "FK_clinic_admins_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_clinic_admins_clinic_id"
          FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "clinic_admins"');
  }
}
