import { In, IsNull } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from '../../modules/appointments/entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum as S } from '../../modules/appointments/enums/appointment-status.enum.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { CLINIC_SERVICE_SEED_IDS } from './clinic-service.seed.js';
import { CLINIC_SEED_IDS } from './clinic.seed.js';

// Must match the fixed ids in pet.seed.ts and clinic.seed.ts.
const PET_MILO = 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf';
const PET_LUNA = '88de8ff0-7bee-4e0c-a38d-534a163ea652';

export const APPOINTMENT_SEED_IDS = {
  PENDING: '5b0d7e1a-2c3f-4a8b-9d10-1e2f3a4b5c01',
  CONFIRMED: '5b0d7e1a-2c3f-4a8b-9d10-1e2f3a4b5c02',
  REJECTED: '5b0d7e1a-2c3f-4a8b-9d10-1e2f3a4b5c03',
  CANCELLED: '5b0d7e1a-2c3f-4a8b-9d10-1e2f3a4b5c04',
  COMPLETED: '5b0d7e1a-2c3f-4a8b-9d10-1e2f3a4b5c05',
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar day in the app timezone (TZ), not UTC: toISOString() would give
// yesterday's date between 00:00 and 07:00 in Asia/Ho_Chi_Minh.
// en-CA formats dates as YYYY-MM-DD.
function dateOffset(days: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TZ || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + days * DAY_MS));
}

function timeOffset(days: number, minutes = 0): Date {
  return new Date(Date.now() + days * DAY_MS + minutes * 60 * 1000);
}

export async function findUserId(
  dataSource: DataSource,
  envKey: string,
  role: RoleEnum,
): Promise<string> {
  const email = process.env[envKey];
  if (!email) {
    throw new Error(`${envKey} must be defined`);
  }

  const user = await dataSource.getRepository(UserEntity).findOne({
    select: { id: true },
    where: { email, roles: { name: role } },
  });
  if (!user) {
    throw new Error(`Run UserSeeder with a ${role} account first`);
  }
  return user.id;
}

export default class AppointmentSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const customerId = await findUserId(
      dataSource,
      'SEED_CUSTOMER_EMAIL',
      RoleEnum.CUSTOMER,
    );
    const clinicAdminId = await findUserId(
      dataSource,
      'SEED_PARTNER_EMAIL',
      RoleEnum.CLINIC_ADMIN,
    );

    const sunriseCheckup = {
      clinic_service_id: CLINIC_SERVICE_SEED_IDS.SUNRISE_CHECKUP,
      service_name_snapshot: 'General Check-up',
      service_price_snapshot: '200000.00',
      service_duration_snapshot: 30,
    };
    const sunriseVaccination = {
      clinic_service_id: CLINIC_SERVICE_SEED_IDS.SUNRISE_VACCINATION,
      service_name_snapshot: 'Vaccination',
      service_price_snapshot: '350000.00',
      service_duration_snapshot: 20,
    };
    const riversideCheckup = {
      ...sunriseCheckup,
      clinic_service_id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_CHECKUP,
    };
    const riversideVaccination = {
      ...sunriseVaccination,
      clinic_service_id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_VACCINATION,
    };

    const appointments: Partial<AppointmentEntity>[] = [
      {
        id: APPOINTMENT_SEED_IDS.PENDING,
        pet_id: PET_MILO,
        clinic_id: CLINIC_SEED_IDS.SUNRISE,
        requested_by: customerId,
        appointment_date: dateOffset(3),
        ...sunriseCheckup,
        symptoms: 'Scratching ears frequently.',
        notes: 'Prefer a morning visit.',
        status: S.PENDING,
        created_at: timeOffset(-1),
      },
      {
        id: APPOINTMENT_SEED_IDS.CONFIRMED,
        pet_id: PET_LUNA,
        clinic_id: CLINIC_SEED_IDS.SUNRISE,
        requested_by: customerId,
        appointment_date: dateOffset(5),
        ...sunriseVaccination,
        notes: 'Annual vaccination.',
        status: S.CONFIRMED,
        reviewed_by: clinicAdminId,
        reviewed_at: timeOffset(-2, 30),
        created_at: timeOffset(-2),
      },
      {
        id: APPOINTMENT_SEED_IDS.REJECTED,
        pet_id: PET_MILO,
        clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
        requested_by: customerId,
        appointment_date: dateOffset(2),
        ...riversideCheckup,
        symptoms: 'Loss of appetite.',
        status: S.REJECTED,
        reviewed_by: clinicAdminId,
        reviewed_at: timeOffset(-3, 30),
        rejection_reason: 'The clinic is fully booked on that day.',
        created_at: timeOffset(-3),
      },
      {
        id: APPOINTMENT_SEED_IDS.CANCELLED,
        pet_id: PET_LUNA,
        clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
        requested_by: customerId,
        appointment_date: dateOffset(4),
        ...riversideVaccination,
        status: S.CANCELLED,
        cancellation_reason: 'Schedule conflict.',
        created_at: timeOffset(-4),
      },
      {
        id: APPOINTMENT_SEED_IDS.COMPLETED,
        pet_id: PET_MILO,
        clinic_id: CLINIC_SEED_IDS.SUNRISE,
        requested_by: customerId,
        appointment_date: dateOffset(-7),
        ...sunriseCheckup,
        symptoms: 'Routine check-up.',
        status: S.COMPLETED,
        reviewed_by: clinicAdminId,
        reviewed_at: timeOffset(-10, 30),
        created_at: timeOffset(-10),
      },
    ];

    const [pending, confirmed, rejected, cancelled, completed] = appointments;
    const history = (
      id: string,
      appointment: Partial<AppointmentEntity>,
      old_status: S | null,
      new_status: S,
      changed_by: string,
      minutesAfterCreate: number,
      reason: string | null = null,
    ): Partial<AppointmentStatusHistoryEntity> => ({
      id,
      appointment_id: appointment.id,
      old_status,
      new_status,
      changed_by,
      reason,
      created_at: new Date(
        (appointment.created_at as Date).getTime() + minutesAfterCreate * 60000,
      ),
    });

    const histories = [
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d01',
        pending,
        null,
        S.PENDING,
        customerId,
        0,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d02',
        confirmed,
        null,
        S.PENDING,
        customerId,
        0,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d03',
        confirmed,
        S.PENDING,
        S.CONFIRMED,
        clinicAdminId,
        30,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d04',
        rejected,
        null,
        S.PENDING,
        customerId,
        0,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d05',
        rejected,
        S.PENDING,
        S.REJECTED,
        clinicAdminId,
        30,
        rejected.rejection_reason,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d06',
        cancelled,
        null,
        S.PENDING,
        customerId,
        0,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d07',
        cancelled,
        S.PENDING,
        S.CANCELLED,
        customerId,
        60,
        cancelled.cancellation_reason,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d08',
        completed,
        null,
        S.PENDING,
        customerId,
        0,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d09',
        completed,
        S.PENDING,
        S.CONFIRMED,
        clinicAdminId,
        30,
      ),
      history(
        '7c1e8f2b-3d4a-4b9c-8e21-2f3a4b5c6d10',
        completed,
        S.CONFIRMED,
        S.COMPLETED,
        clinicAdminId,
        7 * 24 * 60,
      ),
    ];

    await dataSource.transaction(async (manager) => {
      const appointmentRepo = manager.getRepository(AppointmentEntity);

      // Skip only rows whose fixed id already exists. orIgnore() is not used here:
      // it would also silently skip a row that hits the partial unique index
      // (an active booking for the same pet, clinic and date), and the history
      // insert below would then fail with a misleading foreign key error.
      const existing = await appointmentRepo.find({
        select: { id: true },
        where: { id: In(appointments.map((a) => a.id as string)) },
      });
      const existingIds = new Set(existing.map((a) => a.id));
      const missing = appointments.filter(
        (a) => !existingIds.has(a.id as string),
      );

      if (missing.length > 0) {
        await appointmentRepo
          .createQueryBuilder()
          .insert()
          .values(missing)
          .execute();
      }

      for (const appointment of appointments) {
        if (appointment.clinic_service_id) {
          await appointmentRepo.update(
            {
              id: appointment.id as string,
              clinic_service_id: IsNull(),
            },
            { clinic_service_id: appointment.clinic_service_id },
          );
        }
      }

      // History rows only have a primary key to conflict on, so orIgnore is safe.
      await manager
        .getRepository(AppointmentStatusHistoryEntity)
        .createQueryBuilder()
        .insert()
        .values(histories)
        .orIgnore()
        .execute();
    });
  }
}
