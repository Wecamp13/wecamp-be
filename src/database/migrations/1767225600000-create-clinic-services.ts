import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateClinicServices1767225600000 implements MigrationInterface {
  name = 'CreateClinicServices1767225600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "clinic_services" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "clinic_id" uuid NOT NULL,
        "name" character varying NOT NULL,
        "description" text,
        "price" numeric(12,2) NOT NULL,
        "duration_minutes" integer NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_clinic_services_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_clinic_services_clinic_id"
          FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "CHK_clinic_services_price_non_negative" CHECK ("price" >= 0),
        CONSTRAINT "CHK_clinic_services_duration_positive" CHECK ("duration_minutes" > 0)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_clinic_services_clinic_id_is_active"
      ON "clinic_services" ("clinic_id", "is_active")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "clinic_services"');
  }
}
