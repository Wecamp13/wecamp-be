import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createMigrationSchema,
  hasTestDatabase,
  setSeedAccounts,
} from '../../../test/utils/migration-schema.js';
import type { MigrationSchema } from '../../../test/utils/migration-schema.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from '../../modules/appointments/entities/appointment-status-history.entity.js';
import { UserTokenEntity } from '../../modules/auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../../modules/auth/entities/oauth-account.entity.js';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../../modules/clinics/entities/clinic.entity.js';
import { PetEntity } from '../../modules/pets/entities/pet.entity.js';
import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import AppointmentSeeder, {
  APPOINTMENT_SEED_IDS,
} from '../seeds/appointment.seed.js';
import ClinicServiceSeeder from '../seeds/clinic-service.seed.js';
import ClinicSeeder from '../seeds/clinic.seed.js';
import PetSeeder from '../seeds/pet.seed.js';
import RoleSeeder from '../seeds/role.seeder.js';
import UserSeeder from '../seeds/user.seeder.js';
import { CreateAppointments1797824613000 } from './1797824613000-create-appointments.js';

describe.skipIf(!hasTestDatabase)('appointments database migration', () => {
  let schema: MigrationSchema | undefined;
  let dataSource!: DataSource;
  const migration = new CreateAppointments1797824613000();

  beforeAll(async () => {
    setSeedAccounts();
    schema = await createMigrationSchema(
      [
        AppointmentEntity,
        AppointmentStatusHistoryEntity,
        ClinicAdminEntity,
        ClinicEntity,
        ClinicServiceEntity,
        OAuthAccountEntity,
        PetEntity,
        RoleEntity,
        UserEntity,
        UserTokenEntity,
      ],
      ['appointments', 'appointment_status_histories'],
    );
    dataSource = schema.dataSource;
  });

  afterAll(async () => {
    await schema?.drop();
  });

  it('creates the schema the entities describe', async () => {
    const queryRunner = dataSource.createQueryRunner();
    try {
      await migration.up(queryRunner);
    } finally {
      await queryRunner.release();
    }
    expect(await schema?.pendingQueries()).toEqual([]);
    expect(await schema?.indexDefinitions('appointments')).toEqual([
      'CREATE INDEX "IDX_appointments_appointment_date" ON appointments USING btree (appointment_date)',
      'CREATE INDEX "IDX_appointments_clinic_id_status" ON appointments USING btree (clinic_id, status)',
      'CREATE INDEX "IDX_appointments_requested_by" ON appointments USING btree (requested_by)',
      'CREATE UNIQUE INDEX "PK_4a437a9a27e948726b8bb3e36ad" ON appointments USING btree (id)',
      `CREATE UNIQUE INDEX "UQ_appointments_active_pet_clinic_date" ON appointments USING btree (pet_id, clinic_id, appointment_date) WHERE ((status)::text = ANY ((ARRAY['PENDING'::character varying, 'CONFIRMED'::character varying])::text[]))`,
    ]);
    expect(
      await schema?.indexDefinitions('appointment_status_histories'),
    ).toEqual([
      'CREATE INDEX "IDX_appointment_status_histories_appointment_created" ON appointment_status_histories USING btree (appointment_id, created_at)',
      'CREATE UNIQUE INDEX "PK_9162cc35bbcb48b8b25b3c38141" ON appointment_status_histories USING btree (id)',
    ]);
  });

  it('accepts the appointment seed data and keeps it on a second run', async () => {
    for (const Seeder of [
      RoleSeeder,
      UserSeeder,
      PetSeeder,
      ClinicSeeder,
      ClinicServiceSeeder,
      AppointmentSeeder,
    ]) {
      await new Seeder().run(dataSource);
    }

    const readAppointments = () =>
      dataSource.query('SELECT * FROM "appointments" ORDER BY "id"');
    const readHistories = () =>
      dataSource.query(
        'SELECT * FROM "appointment_status_histories" ORDER BY "id"',
      );
    const appointments = await readAppointments();
    const histories = await readHistories();
    expect(
      appointments.map(({ status }: { status: string }) => status).sort(),
    ).toEqual(['CANCELLED', 'COMPLETED', 'CONFIRMED', 'PENDING', 'REJECTED']);
    expect(histories).toHaveLength(10);

    await new AppointmentSeeder().run(dataSource);
    expect(await readAppointments()).toEqual(appointments);
    expect(await readHistories()).toEqual(histories);
  });

  it('seeds statuses, reviews and service snapshots that agree', async () => {
    // The newest history row holds the current status.
    const mismatched = await dataSource.query(`
      SELECT a."id" FROM "appointments" a
      WHERE a."status" <> (
        SELECT h."new_status" FROM "appointment_status_histories" h
        WHERE h."appointment_id" = a."id"
        ORDER BY h."created_at" DESC LIMIT 1
      )`);
    expect(mismatched).toEqual([]);

    // A request is reviewed when it is confirmed or rejected, not when it is cancelled.
    const wronglyReviewed = await dataSource.query(`
      SELECT "id" FROM "appointments"
      WHERE ("reviewed_by" IS NOT NULL) <> ("status" IN ('CONFIRMED', 'REJECTED', 'COMPLETED'))
         OR ("reviewed_by" IS NULL) <> ("reviewed_at" IS NULL)
         OR ("rejection_reason" IS NOT NULL) <> ("status" = 'REJECTED')
         OR ("cancellation_reason" IS NOT NULL) <> ("status" = 'CANCELLED')`);
    expect(wronglyReviewed).toEqual([]);

    const wrongSnapshots = await dataSource.query(`
      SELECT a."id" FROM "appointments" a
      JOIN "clinic_services" s ON s."id" = a."clinic_service_id"
      WHERE s."clinic_id" <> a."clinic_id"
         OR s."name" <> a."service_name_snapshot"
         OR s."price" <> a."service_price_snapshot"
         OR s."duration_minutes" <> a."service_duration_snapshot"`);
    expect(wrongSnapshots).toEqual([]);
  });

  it('enforces defaults, foreign keys and the active booking rule', async () => {
    const readBooking = async (id: string) => {
      const [booking] = await dataSource.query(
        `SELECT "pet_id", "clinic_id", "requested_by", "appointment_date"
         FROM "appointments" WHERE "id" = $1`,
        [id],
      );
      return booking;
    };
    const pending = await readBooking(APPOINTMENT_SEED_IDS.PENDING);
    const confirmed = await readBooking(APPOINTMENT_SEED_IDS.CONFIRMED);
    const insertAppointment = (overrides: Record<string, unknown> = {}) => {
      const row = { ...pending, ...overrides };
      const names = Object.keys(row);
      return dataSource.query(
        `INSERT INTO "appointments" (${names.map((name) => `"${name}"`).join(', ')})
         VALUES (${names.map((_, index) => `$${index + 1}`).join(', ')})
         RETURNING "id", "status"`,
        Object.values(row),
      );
    };

    // Same pet, clinic and day as an active booking.
    for (const booking of [pending, confirmed]) {
      await expect(insertAppointment(booking)).rejects.toThrow(
        /UQ_appointments_active_pet_clinic_date/,
      );
    }

    // Inactive statuses do not hold the slot.
    for (const status of ['CANCELLED', 'COMPLETED']) {
      await expect(insertAppointment({ status })).resolves.toHaveLength(1);
    }
    const [rejected] = await insertAppointment({ status: 'REJECTED' });

    const [created] = await insertAppointment({
      appointment_date: '2030-01-01',
    });
    expect(created.status).toBe('PENDING');

    for (const column of [
      'pet_id',
      'clinic_id',
      'clinic_service_id',
      'requested_by',
      'reviewed_by',
    ]) {
      await expect(
        insertAppointment({
          appointment_date: '2030-01-02',
          [column]: randomUUID(),
        }),
      ).rejects.toThrow(/foreign key/);
    }

    const insertHistory = (appointmentId: string, changedBy: string) =>
      dataSource.query(
        `INSERT INTO "appointment_status_histories"
          ("appointment_id", "changed_by", "new_status")
         VALUES ($1, $2, 'REJECTED')`,
        [appointmentId, changedBy],
      );
    await expect(
      insertHistory(randomUUID(), pending.requested_by),
    ).rejects.toThrow(/foreign key/);
    await expect(insertHistory(rejected.id, randomUUID())).rejects.toThrow(
      /foreign key/,
    );

    // The history goes with its appointment.
    await insertHistory(rejected.id, pending.requested_by);
    await dataSource.query('DELETE FROM "appointments" WHERE "id" = $1', [
      rejected.id,
    ]);
    expect(
      await dataSource.query(
        'SELECT 1 FROM "appointment_status_histories" WHERE "appointment_id" = $1',
        [rejected.id],
      ),
    ).toEqual([]);
  });

  it('rolls back both tables', async () => {
    const queryRunner = dataSource.createQueryRunner();
    try {
      await migration.down(queryRunner);
      expect(await queryRunner.hasTable('appointment_status_histories')).toBe(
        false,
      );
      expect(await queryRunner.hasTable('appointments')).toBe(false);
    } finally {
      await queryRunner.release();
    }
  });
});
