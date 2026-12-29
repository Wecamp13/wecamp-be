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
import { NotificationEntity } from '../../modules/notifications/entities/notification.entity.js';
import { PetEntity } from '../../modules/pets/entities/pet.entity.js';
import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import AppointmentSeeder from '../seeds/appointment.seed.js';
import ClinicServiceSeeder from '../seeds/clinic-service.seed.js';
import ClinicSeeder from '../seeds/clinic.seed.js';
import NotificationSeeder from '../seeds/notification.seed.js';
import PetSeeder from '../seeds/pet.seed.js';
import RoleSeeder from '../seeds/role.seeder.js';
import UserSeeder from '../seeds/user.seeder.js';
import { CreateNotifications1798516800000 } from './1798516800000-create-notifications.js';

describe.skipIf(!hasTestDatabase)('notifications database migration', () => {
  let schema: MigrationSchema | undefined;
  let dataSource!: DataSource;
  const migration = new CreateNotifications1798516800000();

  beforeAll(async () => {
    setSeedAccounts();
    schema = await createMigrationSchema(
      [
        AppointmentEntity,
        AppointmentStatusHistoryEntity,
        ClinicAdminEntity,
        ClinicEntity,
        ClinicServiceEntity,
        NotificationEntity,
        OAuthAccountEntity,
        PetEntity,
        RoleEntity,
        UserEntity,
        UserTokenEntity,
      ],
      ['notifications'],
    );
    dataSource = schema.dataSource;
  });

  afterAll(async () => {
    await schema?.drop();
  });

  it('creates the schema the entity describes', async () => {
    const queryRunner = dataSource.createQueryRunner();
    try {
      await migration.up(queryRunner);
    } finally {
      await queryRunner.release();
    }
    expect(await schema?.pendingQueries()).toEqual([]);
    expect(await schema?.indexDefinitions('notifications')).toEqual([
      'CREATE INDEX "IDX_notifications_user_id_created_at" ON notifications USING btree (user_id, created_at)',
      'CREATE INDEX "IDX_notifications_user_id_unread" ON notifications USING btree (user_id) WHERE (is_read = false)',
      'CREATE UNIQUE INDEX "PK_6a72c3c0f683f6462415e653c3a" ON notifications USING btree (id)',
    ]);
  });

  it('accepts the notification seed data and keeps the read state on a second run', async () => {
    for (const Seeder of [
      RoleSeeder,
      UserSeeder,
      PetSeeder,
      ClinicSeeder,
      ClinicServiceSeeder,
      AppointmentSeeder,
      NotificationSeeder,
    ]) {
      await new Seeder().run(dataSource);
    }

    const readNotifications = () =>
      dataSource.query('SELECT * FROM "notifications" ORDER BY "id"');
    expect(await readNotifications()).toHaveLength(14);

    // A user reads everything between the two runs.
    await dataSource.query(
      `UPDATE "notifications" SET "is_read" = true, "read_at" = now()
       WHERE "is_read" = false`,
    );
    const afterReading = await readNotifications();
    await new NotificationSeeder().run(dataSource);
    expect(await readNotifications()).toEqual(afterReading);
  });

  it('enforces defaults, required columns and the recipient foreign key', async () => {
    const [{ user_id }] = await dataSource.query(
      'SELECT "user_id" FROM "notifications" LIMIT 1',
    );
    const insertNotification = (recipient: string, title: string | null) =>
      dataSource.query(
        `INSERT INTO "notifications" ("user_id", "type", "title", "message")
         VALUES ($1, 'SYSTEM_ANNOUNCEMENT', $2, 'Message')
         RETURNING *`,
        [recipient, title],
      );

    const [created] = await insertNotification(user_id, 'Title');
    expect(created).toMatchObject({
      data: null,
      is_read: false,
      read_at: null,
    });
    expect(created.created_at).toBeInstanceOf(Date);

    await expect(insertNotification(user_id, null)).rejects.toThrow(
      /not-null constraint/,
    );
    await expect(insertNotification(randomUUID(), 'Title')).rejects.toThrow(
      /foreign key/,
    );
  });

  it('rolls back the table', async () => {
    const queryRunner = dataSource.createQueryRunner();
    try {
      await migration.down(queryRunner);
      expect(await queryRunner.hasTable('notifications')).toBe(false);
    } finally {
      await queryRunner.release();
    }
  });
});
