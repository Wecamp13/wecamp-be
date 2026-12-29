import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ClinicServiceSeeder, {
  clinicServiceFixtures,
} from '../seeds/clinic-service.seed.js';
import { CLINIC_SEED_IDS } from '../seeds/clinic.seed.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../../modules/clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { AddClinicServiceDeletedAt1767226800000 } from './1767226800000-add-clinic-service-deleted-at.js';
import { CreateClinicAdmins1767226200000 } from './1767226200000-create-clinic-admins.js';
import { CreateClinicServices1767225600000 } from './1767225600000-create-clinic-services.js';
import { RequireClinicAdminJoinedAt1797638400000 } from './1797638400000-require-clinic-admin-joined-at.js';
import { AddClinicServiceSymptoms1798502400000 } from './1798502400000-add-clinic-service-symptoms.js';

const clinicAId = CLINIC_SEED_IDS.A;
const clinicBId = CLINIC_SEED_IDS.B;
const clinicCId = CLINIC_SEED_IDS.C;

describe('clinic service seed fixtures', () => {
  it('covers active, inactive, isolated, and service-free clinics', () => {
    const clinicAServices = clinicServiceFixtures.filter(
      (service) => service.clinic_id === clinicAId,
    );
    const clinicBServices = clinicServiceFixtures.filter(
      (service) => service.clinic_id === clinicBId,
    );

    expect(clinicAServices).toHaveLength(3);
    expect(clinicAServices.some((service) => service.is_active)).toBe(true);
    expect(clinicAServices.some((service) => !service.is_active)).toBe(true);
    expect(clinicBServices).toHaveLength(2);
    expect(
      clinicServiceFixtures.some(
        (service) => String(service.clinic_id) === clinicCId,
      ),
    ).toBe(false);
  });

  it('includes optional symptom fixtures and omits symptoms on some services', () => {
    expect(
      clinicServiceFixtures.some(
        (service) => typeof service.symptoms === 'string' && service.symptoms.length > 0,
      ),
    ).toBe(true);
    expect(clinicServiceFixtures.some((service) => service.symptoms === null)).toBe(
      true,
    );
  });

  it('uses the same clinic IDs as the clinic fixtures for appointment services', () => {
    for (const service of clinicServiceFixtures.slice(5)) {
      expect([
        CLINIC_SEED_IDS.SUNRISE,
        CLINIC_SEED_IDS.RIVERSIDE,
      ]).toContain(service.clinic_id);
    }
  });
});

describe('clinic admin entity metadata', () => {
  it('maps the user and clinic IDs as the composite primary key', () => {
    const primaryColumns = getMetadataArgsStorage().columns
      .filter(
        ({ target, options }) =>
          target === ClinicAdminEntity && options.primary === true,
      )
      .map(({ propertyName }) => propertyName);

    expect(primaryColumns).toEqual(['user_id', 'clinic_id']);
  });
});

const testDatabase = {
  host: process.env.TEST_DB_HOST,
  port: Number(process.env.TEST_DB_PORT ?? 5432),
  username: process.env.TEST_DB_USERNAME,
  password: process.env.TEST_DB_PASSWORD,
  database: process.env.TEST_DB_DATABASE,
};
const hasTestDatabase = Boolean(
  testDatabase.host && testDatabase.username && testDatabase.database,
);

describe.skipIf(!hasTestDatabase)(
  'clinic services database migration',
  () => {
    let dataSource!: DataSource;
    let schemaName: string;

    beforeAll(async () => {
      schemaName = `clinic_services_test_${randomUUID().replaceAll('-', '')}`;

      const bootstrapDataSource = new DataSource({
        type: 'postgres',
        ...testDatabase,
      });
      await bootstrapDataSource.initialize();
      await bootstrapDataSource.query(`CREATE SCHEMA "${schemaName}"`);
      await bootstrapDataSource.destroy();

      dataSource = new DataSource({
        type: 'postgres',
        ...testDatabase,
        entities: [ClinicEntity, ClinicServiceEntity],
        synchronize: false,
        extra: { options: `-c search_path=${schemaName}` },
      });
      await dataSource.initialize();
      await dataSource.query(`
        CREATE TABLE "clinics" (
          "id" uuid PRIMARY KEY,
          "name" character varying NOT NULL
        )
      `);
      await dataSource.query(`
        CREATE TABLE "users" (
          "id" uuid PRIMARY KEY
        )
      `);
    });

    afterAll(async () => {
      if (dataSource?.isInitialized) {
        await dataSource.query(`DROP SCHEMA "${schemaName}" CASCADE`);
        await dataSource.destroy();
      }
    });

    it('applies constraints, seeds valid services, and rolls back cleanly', async () => {
      await dataSource.query(
        `INSERT INTO "clinics" ("id", "name")
         VALUES ($1, $2), ($3, $4), ($5, $6), ($7, $8), ($9, $10)`,
        [
          clinicAId,
          'Clinic A',
          clinicBId,
          'Clinic B',
          clinicCId,
          'Clinic C',
          CLINIC_SEED_IDS.SUNRISE,
          'Sunrise Pet Clinic',
          CLINIC_SEED_IDS.RIVERSIDE,
          'Riverside Animal Care',
        ],
      );

      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      const migration = new CreateClinicServices1767225600000();
      const deletedAtMigration = new AddClinicServiceDeletedAt1767226800000();
      const symptomsMigration = new AddClinicServiceSymptoms1798502400000();

      try {
        await migration.up(queryRunner);
        await deletedAtMigration.up(queryRunner);
        expect(await queryRunner.hasColumn('clinic_services', 'deleted_at')).toBe(
          true,
        );
        await symptomsMigration.up(queryRunner);
        expect(await queryRunner.hasColumn('clinic_services', 'symptoms')).toBe(
          true,
        );
        await new ClinicServiceSeeder().run(dataSource);

        const seededRows: Array<{
          clinic_id: string;
          is_active: boolean;
          symptoms: string | null;
        }> = await queryRunner.query(
          'SELECT "clinic_id", "is_active", "symptoms" FROM "clinic_services"',
        );
        expect(seededRows).toHaveLength(clinicServiceFixtures.length);
        expect(seededRows.some((service) => service.symptoms !== null)).toBe(true);
        expect(seededRows.some((service) => service.symptoms === null)).toBe(true);
        expect(
          seededRows.filter((service) => service.clinic_id === clinicAId),
        ).toHaveLength(3);
        expect(
          seededRows.filter((service) => service.clinic_id === clinicBId),
        ).toHaveLength(2);
        expect(
          seededRows.some((service) => service.clinic_id === clinicCId),
        ).toBe(false);
        expect(
          seededRows.filter(
            (service) => service.clinic_id === CLINIC_SEED_IDS.SUNRISE,
          ),
        ).toHaveLength(2);
        expect(
          seededRows.filter(
            (service) => service.clinic_id === CLINIC_SEED_IDS.RIVERSIDE,
          ),
        ).toHaveLength(2);

        const clinicAActiveServices = await dataSource
          .getRepository(ClinicServiceEntity)
          .find({ where: { clinic_id: clinicAId, is_active: true } });
        const clinicBActiveServices = await dataSource
          .getRepository(ClinicServiceEntity)
          .find({ where: { clinic_id: clinicBId, is_active: true } });
        const clinicCActiveServices = await dataSource
          .getRepository(ClinicServiceEntity)
          .find({ where: { clinic_id: clinicCId, is_active: true } });

        expect(clinicAActiveServices).toHaveLength(2);
        expect(
          clinicAActiveServices.every(
            (service) => service.clinic_id === clinicAId && service.is_active,
          ),
        ).toBe(true);
        expect(clinicBActiveServices).toHaveLength(2);
        expect(clinicCActiveServices).toEqual([]);

        const serviceToSoftDelete = await dataSource
          .getRepository(ClinicServiceEntity)
          .findOneBy({ clinic_id: clinicAId, is_active: true });
        if (!serviceToSoftDelete) {
          throw new Error('Expected an active seeded service in Clinic A');
        }
        await dataSource
          .getRepository(ClinicServiceEntity)
          .softDelete({ id: serviceToSoftDelete.id });
        await expect(
          dataSource
            .getRepository(ClinicServiceEntity)
            .findOneBy({ id: serviceToSoftDelete.id }),
        ).resolves.toBeNull();

        await expect(
          queryRunner.query(
            `INSERT INTO "clinic_services"
              ("clinic_id", "name", "price", "duration_minutes")
              VALUES ($1, 'Invalid clinic', 10, 10)`,
            ['90000000-0000-4000-8000-000000000001'],
          ),
        ).rejects.toThrow();

        await expect(
          queryRunner.query(
            `INSERT INTO "clinic_services"
              ("clinic_id", "name", "price", "duration_minutes")
              VALUES ($1, 'Negative price', -1, 10)`,
            [clinicAId],
          ),
        ).rejects.toThrow();

        await expect(
          queryRunner.query(
            `INSERT INTO "clinic_services"
              ("clinic_id", "name", "price", "duration_minutes")
              VALUES ($1, 'Zero duration', 10, 0)`,
            [clinicAId],
          ),
        ).rejects.toThrow();

        await expect(
          queryRunner.query(
            `INSERT INTO "clinic_services"
              ("clinic_id", "name", "price", "duration_minutes")
              VALUES ($1, 'Negative duration', 10, -1)`,
            [clinicAId],
          ),
        ).rejects.toThrow();

        await symptomsMigration.down(queryRunner);
        expect(
          await queryRunner.hasColumn('clinic_services', 'symptoms'),
        ).toBe(false);
        await deletedAtMigration.down(queryRunner);
        expect(
          await queryRunner.hasColumn('clinic_services', 'deleted_at'),
        ).toBe(false);
        await migration.down(queryRunner);
        expect(await queryRunner.hasTable('clinic_services')).toBe(false);
      } finally {
        await queryRunner.release();
      }
    });

    it('migrates clinic-admin assignments with composite keys and foreign keys', async () => {
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      const migration = new CreateClinicAdmins1767226200000();
      const joinedAtMigration = new RequireClinicAdminJoinedAt1797638400000();

      try {
        await migration.up(queryRunner);
        await queryRunner.query('INSERT INTO "users" ("id") VALUES ($1)', [
          '40000000-0000-4000-8000-000000000001',
        ]);
        await queryRunner.query(
          'INSERT INTO "clinic_admins" ("user_id", "clinic_id", "joined_at") VALUES ($1, $2, NULL)',
          ['40000000-0000-4000-8000-000000000001', clinicAId],
        );
        await joinedAtMigration.up(queryRunner);
        const existingAssignment = await queryRunner.query(
          'SELECT "joined_at" FROM "clinic_admins" WHERE "user_id" = $1 AND "clinic_id" = $2',
          ['40000000-0000-4000-8000-000000000001', clinicAId],
        );
        expect(existingAssignment[0].joined_at).toBeInstanceOf(Date);

        await queryRunner.query(
          'INSERT INTO "clinic_admins" ("user_id", "clinic_id") VALUES ($1, $2)',
          ['40000000-0000-4000-8000-000000000001', clinicBId],
        );
        const newAssignment = await queryRunner.query(
          'SELECT "joined_at" FROM "clinic_admins" WHERE "user_id" = $1 AND "clinic_id" = $2',
          ['40000000-0000-4000-8000-000000000001', clinicBId],
        );
        expect(newAssignment[0].joined_at).toBeInstanceOf(Date);

        const assignments = await queryRunner.query(
          'SELECT "clinic_id" FROM "clinic_admins" WHERE "user_id" = $1',
          ['40000000-0000-4000-8000-000000000001'],
        );
        expect(assignments).toHaveLength(2);

        await expect(
          queryRunner.query(
            'INSERT INTO "clinic_admins" ("user_id", "clinic_id") VALUES ($1, $2)',
            ['40000000-0000-4000-8000-000000000002', clinicAId],
          ),
        ).rejects.toThrow();

        await expect(
          queryRunner.query(
            'INSERT INTO "clinic_admins" ("user_id", "clinic_id") VALUES ($1, $2)',
            [
              '40000000-0000-4000-8000-000000000001',
              '90000000-0000-4000-8000-000000000001',
            ],
          ),
        ).rejects.toThrow();

        await joinedAtMigration.down(queryRunner);
        await migration.down(queryRunner);
        expect(await queryRunner.hasTable('clinic_admins')).toBe(false);
      } finally {
        await queryRunner.release();
      }
    });
  },
);
