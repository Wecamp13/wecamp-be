import { In, IsNull } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from '../../modules/appointments/entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum as S } from '../../modules/appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { CLINIC_SERVICE_SEED_IDS } from './clinic-service.seed.js';
import { CLINIC_SEED_IDS } from './clinic.seed.js';
import {
  findCustomerUsers,
  findClinicAdminUsers,
  findClinics,
  findClinicServices,
  findPetsByOwner,
  isDemoEnabled,
  deterministicUuid,
  createRng,
  randomInt,
  pickRandom,
  shuffle,
  dateOffset,
} from './_seed-helpers.js';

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

const BULK_SYMPTOMS = [
  'Scratching at the ears and shaking the head frequently.',
  'Vomiting after meals and refusing dry food since yesterday.',
  'Soft stools for two days with reduced appetite.',
  'Routine annual wellness examination, no specific complaints.',
  'Limping on the left hind leg after a walk in the park.',
  'Itchy, red skin on the belly and paws.',
  'Due for the annual rabies booster vaccination.',
  'Coughing at night and clear nasal discharge for three days.',
  'Frequent urination and licking at the genital area.',
  'Bad breath and reluctance to chew hard food.',
  'Weight gain and low energy during daily walks.',
  'Eye redness with watery discharge from the left eye.',
];

const BULK_NOTES = [
  'Please call thirty minutes before arrival.',
  'Prefer a morning appointment if possible.',
  'Owner will bring previous vaccination records.',
  'Pet is nervous in the waiting room and may need a quiet space.',
  'First visit to this clinic.',
  'Owner requests a written estimate before any procedure.',
  'Pet has been fasting since the night before.',
  'Owner would like a follow-up call after the visit.',
];

const BULK_REJECTION_REASONS = [
  'The clinic is fully booked on that date. Please choose another day.',
  'The requested service is not available at this clinic during the selected period.',
  'The veterinarian is attending a training session on that day.',
  'The clinic is closed for scheduled maintenance on that date.',
];

const BULK_CANCELLATION_REASONS = [
  'The owner has a schedule conflict and will rebook later.',
  'The pet’s condition improved and the owner chose to postpone the visit.',
  'The owner found a closer clinic for this routine visit.',
  'The appointment was duplicated by mistake.',
];

const BULK_COMPLETION_NOTES = [
  'The visit was completed and follow-up advice was given to the owner.',
  'The service was completed as planned and the owner received a discharge summary.',
  'The procedure was completed without complications.',
];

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
      oldStatus: S | null,
      newStatus: S,
      changedBy: string,
      minutesAfterCreate: number,
      reason: string | null = null,
    ): Partial<AppointmentStatusHistoryEntity> => ({
      id,
      appointment_id: appointment.id,
      old_status: oldStatus,
      new_status: newStatus,
      changed_by: changedBy,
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
        rejected.rejection_reason ?? null,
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
        cancelled.cancellation_reason ?? null,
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

    // ------------------------------------------------------------------
    // Bulk demo appointments (only when SEED_DEMO_ENABLED=true). The fixed
    // appointments above are intentionally left untouched so the migration
    // specs (which run this seeder without demo mode) keep asserting exactly
    // the five core appointments.
    // ------------------------------------------------------------------
    if (isDemoEnabled()) {
      await this.seedBulkAppointments(dataSource);
    }

    console.log(
      '[Seeder] Appointments seeded: 5 core appointments plus bulk demo appointments',
    );
  }

  private async seedBulkAppointments(dataSource: DataSource): Promise<void> {
    const primaryCustomerEmail = process.env.SEED_CUSTOMER_EMAIL;
    const customerList = await findCustomerUsers(dataSource);
    customerList.sort((a, b) => a.email.localeCompare(b.email));
    const customers = customerList.filter((c) => c.email !== primaryCustomerEmail);

    const clinics = await findClinics(dataSource);
    clinics.sort((a, b) => a.id.localeCompare(b.id));
    const clinicServices = new Map<string, ClinicServiceEntity[]>();
    for (const clinic of clinics) {
      clinicServices.set(
        clinic.id,
        await findClinicServices(dataSource, clinic.id),
      );
    }

    const clinicAdmins = await findClinicAdminUsers(dataSource);
    clinicAdmins.sort((a, b) => a.email.localeCompare(b.email));
    const assignments = await dataSource
      .getRepository(ClinicAdminEntity)
      .find();
    const adminsByClinic = new Map<string, string[]>();
    for (const assignment of assignments) {
      const list = adminsByClinic.get(assignment.clinic_id) ?? [];
      list.push(assignment.user_id);
      adminsByClinic.set(assignment.clinic_id, list);
    }

    const activeStatuses: S[] = [S.PENDING, S.CONFIRMED];
    const allStatuses: S[] = [
      S.PENDING,
      S.CONFIRMED,
      S.REJECTED,
      S.CANCELLED,
      S.COMPLETED,
    ];
    const statusOrder = shuffle([...allStatuses], createRng('appointment-status-order'));

    const appointmentRepo = dataSource.getRepository(AppointmentEntity);
    const existingRows = await appointmentRepo.find({
      select: {
        id: true,
        pet_id: true,
        clinic_id: true,
        appointment_date: true,
        status: true,
      },
    });
    const existingIds = new Set(existingRows.map((r) => r.id));
    // Every active booking already in the database holds its slot, so new
    // candidates must not reuse it (partial unique index).
    const usedActiveSlots = new Set<string>();
    for (const row of existingRows) {
      if (activeStatuses.includes(row.status)) {
        usedActiveSlots.add(`${row.pet_id}|${row.clinic_id}|${row.appointment_date}`);
      }
    }

    const appointments: Partial<AppointmentEntity>[] = [];
    const histories: Partial<AppointmentStatusHistoryEntity>[] = [];
    let statusIndex = 0;

    for (const customer of customers) {
      const pets = await findPetsByOwner(dataSource, customer.id);
      pets.sort((a, b) => a.id.localeCompare(b.id));

      for (const pet of pets) {
        const petRng = createRng(`appointments-${pet.id}`);
        const petCount = randomInt(0, 3, petRng);

        for (let k = 0; k < petCount; k++) {
          const id = deterministicUuid(`appointment-${customer.id}-${pet.id}-${k}`);
          const status = statusOrder[statusIndex % statusOrder.length];
          statusIndex++;

          const clinic = pickRandom(clinics, petRng);
          const services = clinicServices.get(clinic.id) ?? [];
          const activeServices = services.filter((s) => s.is_active);
          const service =
            activeServices.length > 0
              ? pickRandom(activeServices, petRng)
              : null;

          const isActive = activeStatuses.includes(status);
          const date = isActive
            ? dateOffset(randomInt(1, 45, petRng))
            : dateOffset(-randomInt(1, 60, petRng));
          const symptoms =
            petRng() < 0.8 ? pickRandom(BULK_SYMPTOMS, petRng) : null;
          const notes =
            petRng() < 0.4 ? pickRandom(BULK_NOTES, petRng) : null;
          const createdDaysAgo = randomInt(1, 25, petRng);
          const createdAt = timeOffset(-createdDaysAgo, -randomInt(0, 600, petRng));

          // Owned by another customer? Then skip without inserting.
          if (existingIds.has(id)) {
            continue;
          }
          if (isActive) {
            const slotKey = `${pet.id}|${clinic.id}|${date}`;
            if (usedActiveSlots.has(slotKey)) {
              continue;
            }
            usedActiveSlots.add(slotKey);
          }

          const isReviewed =
            status === S.CONFIRMED ||
            status === S.REJECTED ||
            status === S.COMPLETED;
          const clinicAdminPool =
            (adminsByClinic.get(clinic.id) ?? []).filter((userId) =>
              clinicAdmins.some((admin) => admin.id === userId),
            );
          const reviewedBy = isReviewed
            ? clinicAdminPool.length > 0
              ? pickRandom(clinicAdminPool, petRng)
              : pickRandom(clinicAdmins, petRng).id
            : null;
          const reviewedAt =
            reviewedBy === null
              ? null
              : new Date(createdAt.getTime() + 60 * 60 * 1000);

          const appointment: Partial<AppointmentEntity> = {
            id,
            pet_id: pet.id,
            clinic_id: clinic.id,
            clinic_service_id: service?.id ?? null,
            service_name_snapshot: service?.name ?? null,
            service_price_snapshot: service?.price ?? null,
            service_duration_snapshot: service?.duration_minutes ?? null,
            requested_by: customer.id,
            appointment_date: date,
            symptoms,
            notes,
            status,
            reviewed_by: reviewedBy,
            reviewed_at: reviewedAt,
            rejection_reason:
              status === S.REJECTED
                ? pickRandom(BULK_REJECTION_REASONS, petRng)
                : null,
            cancellation_reason:
              status === S.CANCELLED
                ? pickRandom(BULK_CANCELLATION_REASONS, petRng)
                : null,
            created_at: createdAt,
          };
          if (status === S.COMPLETED) {
            appointment.notes = pickRandom(BULK_COMPLETION_NOTES, petRng);
          }
          appointments.push(appointment);

          histories.push({
            id: deterministicUuid(`history-${id}-initial`),
            appointment_id: id,
            old_status: null,
            new_status: S.PENDING,
            changed_by: customer.id,
            reason: null,
            created_at: createdAt,
          });
          if (status !== S.PENDING) {
            histories.push({
              id: deterministicUuid(`history-${id}-final`),
              appointment_id: id,
              old_status: S.PENDING,
              new_status: status,
              changed_by:
                status === S.CANCELLED ? customer.id : (reviewedBy ?? customer.id),
              reason:
                status === S.REJECTED
                  ? appointment.rejection_reason ?? null
                  : status === S.CANCELLED
                    ? appointment.cancellation_reason ?? null
                    : null,
              created_at:
                status === S.CANCELLED
                  ? new Date(createdAt.getTime() + 30 * 60 * 1000)
                  : (reviewedAt ?? createdAt),
            });
          }
        }
      }
    }

    if (appointments.length === 0) {
      console.log('[Seeder] No bulk appointments to create');
      return;
    }

    await dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(AppointmentEntity);
      const existing = await repo.find({
        select: { id: true },
        where: { id: In(appointments.map((a) => a.id as string)) },
      });
      const existingIdsNow = new Set(existing.map((a) => a.id));
      const missing = appointments.filter((a) => !existingIdsNow.has(a.id as string));
      if (missing.length > 0) {
        await repo.createQueryBuilder().insert().values(missing).execute();
      }
      const historyRepo = manager.getRepository(AppointmentStatusHistoryEntity);
      const histExisting = await historyRepo.find({
        select: { id: true },
        where: { id: In(histories.map((h) => h.id as string)) },
      });
      const histExistingIds = new Set(histExisting.map((h) => h.id));
      const histMissing = histories.filter(
        (h) => !histExistingIds.has(h.id as string),
      );
      if (histMissing.length > 0) {
        await historyRepo
          .createQueryBuilder()
          .insert()
          .values(histMissing)
          .execute();
      }
    });

    console.log(
      `[Seeder] Bulk appointments created: ${appointments.length} appointments, ${histories.length} history rows`,
    );
  }
}
