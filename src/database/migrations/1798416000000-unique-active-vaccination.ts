import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueActiveVaccination1798416000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DO $$
      DECLARE duplicate_ids uuid[];
      BEGIN
        SELECT array_agg(id ORDER BY id) INTO duplicate_ids
        FROM vaccination_records
        WHERE deleted_at IS NULL
        GROUP BY pet_id, LOWER(BTRIM(vaccine_name)), administered_at
        HAVING COUNT(*) > 1
        LIMIT 1;
        IF duplicate_ids IS NOT NULL THEN
          RAISE EXCEPTION 'Resolve duplicate active vaccination IDs before migration: %', duplicate_ids;
        END IF;
      END $$;
    `);
    await runner.query(`
      CREATE UNIQUE INDEX uq_vaccination_active_pet_vaccine_date
      ON vaccination_records (pet_id, LOWER(BTRIM(vaccine_name)), administered_at)
      WHERE deleted_at IS NULL
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX uq_vaccination_active_pet_vaccine_date');
  }
}
