import type { MigrationInterface, QueryRunner } from 'typeorm';

// Primary and foreign key names are the ones TypeORM's default naming strategy
// derives from the entities, so `synchronize` in development sees no difference
// on a database built by this migration. Index names come from the entities.
// Depends on pets, clinics and users, and on CreateClinicServices1767225600000.
export class CreateAppointments1797824613000 implements MigrationInterface {
  name = 'CreateAppointments1797824613000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "appointments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "pet_id" uuid NOT NULL,
        "clinic_id" uuid NOT NULL,
        "clinic_service_id" uuid,
        "requested_by" uuid NOT NULL,
        "appointment_date" date NOT NULL,
        "service_name_snapshot" character varying,
        "service_price_snapshot" numeric(12,2),
        "service_duration_snapshot" integer,
        "symptoms" text,
        "notes" text,
        "status" character varying(20) NOT NULL DEFAULT 'PENDING',
        "reviewed_by" uuid,
        "reviewed_at" TIMESTAMP WITH TIME ZONE,
        "rejection_reason" text,
        "cancellation_reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_4a437a9a27e948726b8bb3e36ad" PRIMARY KEY ("id"),
        CONSTRAINT "FK_47439f4739409e7e27f2e5444d5"
          FOREIGN KEY ("pet_id") REFERENCES "pets"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_5de9b36b534afa4cdfc183b9e41"
          FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_7d49bde81ee591f54f9abe16ca4"
          FOREIGN KEY ("clinic_service_id") REFERENCES "clinic_services"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_d02272efc20bf833e10a723b5d7"
          FOREIGN KEY ("requested_by") REFERENCES "users"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "FK_3ed73ef550a53c5c8b2f55530ce"
          FOREIGN KEY ("reviewed_by") REFERENCES "users"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_appointments_clinic_id_status"
      ON "appointments" ("clinic_id", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_appointments_requested_by"
      ON "appointments" ("requested_by")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_appointments_appointment_date"
      ON "appointments" ("appointment_date")
    `);
    // Blocks a second active booking for the same pet, clinic and day.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_appointments_active_pet_clinic_date"
      ON "appointments" ("pet_id", "clinic_id", "appointment_date")
      WHERE "status" IN ('PENDING', 'CONFIRMED')
    `);

    await queryRunner.query(`
      CREATE TABLE "appointment_status_histories" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "appointment_id" uuid NOT NULL,
        "changed_by" uuid NOT NULL,
        "old_status" character varying(20),
        "new_status" character varying(20) NOT NULL,
        "reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_9162cc35bbcb48b8b25b3c38141" PRIMARY KEY ("id"),
        CONSTRAINT "FK_0bbbcf2cfd91fea86181891894f"
          FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
          ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_033e411955ca8d2946989be4012"
          FOREIGN KEY ("changed_by") REFERENCES "users"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_appointment_status_histories_appointment_created"
      ON "appointment_status_histories" ("appointment_id", "created_at")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "appointment_status_histories"');
    await queryRunner.query('DROP TABLE "appointments"');
  }
}
