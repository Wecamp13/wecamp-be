import type { MigrationInterface, QueryRunner } from 'typeorm';

// Primary and foreign key names are the ones TypeORM's default naming strategy
// derives from the entity, so `synchronize` in development sees no difference
// on a database built by this migration. Index names come from the entity.
// Depends on users only.
export class CreateNotifications1798516800000 implements MigrationInterface {
  name = 'CreateNotifications1798516800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "type" character varying(50) NOT NULL,
        "title" character varying NOT NULL,
        "message" text NOT NULL,
        "data" jsonb,
        "is_read" boolean NOT NULL DEFAULT false,
        "read_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"),
        CONSTRAINT "FK_9a8a82462cab47c73d25f49261f"
          FOREIGN KEY ("user_id") REFERENCES "users"("id")
          ON DELETE NO ACTION ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_user_id_created_at"
      ON "notifications" ("user_id", "created_at")
    `);
    // Serves the unread count without indexing notifications already read.
    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_user_id_unread"
      ON "notifications" ("user_id")
      WHERE "is_read" = false
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "notifications"');
  }
}
