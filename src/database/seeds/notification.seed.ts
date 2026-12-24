import { In } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum as S } from '../../modules/appointments/enums/appointment-status.enum.js';
import { NotificationEntity } from '../../modules/notifications/entities/notification.entity.js';
import { NotificationTypeEnum as T } from '../../modules/notifications/enums/notification-type.enum.js';
import { APPOINTMENT_SEED_IDS, findUserId } from './appointment.seed.js';

const HOUR_MS = 60 * 60 * 1000;

type AppointmentSeedKey = keyof typeof APPOINTMENT_SEED_IDS;

export type NotificationSeedAppointment = Pick<
  AppointmentEntity,
  'id' | 'clinic_id' | 'appointment_date' | 'service_name_snapshot'
> & {
  clinic: { name: string };
  pet: { name: string };
  status_histories: {
    new_status: S;
    reason: string | null;
    created_at: Date;
  }[];
};

export type NotificationSeedRecipients = {
  customerId: string;
  clinicAdminId: string;
  adminId: string;
};

export type NotificationFixture = Omit<NotificationEntity, 'user'>;

export function buildNotificationFixtures(
  { customerId, clinicAdminId, adminId }: NotificationSeedRecipients,
  appointments: NotificationSeedAppointment[],
  now: Date = new Date(),
): NotificationFixture[] {
  const findAppointment = (key: AppointmentSeedKey) => {
    const appointment = appointments.find(
      (a) => a.id === APPOINTMENT_SEED_IDS[key],
    );
    if (!appointment) {
      throw new Error(
        `Run AppointmentSeeder first: the ${key} appointment is missing`,
      );
    }
    return appointment;
  };

  const readState = (isRead: boolean, createdAt: Date) => ({
    is_read: isRead,
    read_at: isRead ? new Date(createdAt.getTime() + HOUR_MS) : null,
    created_at: createdAt,
  });

  // The time and reason come from the stored status change, so they still match
  // when the appointments were seeded on an earlier day.
  const forAppointment = (
    id: string,
    user_id: string,
    key: AppointmentSeedKey,
    status: S,
    type: T,
    isRead: boolean,
    title: string,
    describe: (details: string) => string,
  ): NotificationFixture => {
    const appointment = findAppointment(key);
    const change = appointment.status_histories.find(
      (history) => history.new_status === status,
    );
    if (!change) {
      throw new Error(
        `Run AppointmentSeeder first: the ${key} appointment has no ${status} history`,
      );
    }

    const details = `${appointment.pet.name} at ${appointment.clinic.name} on ${appointment.appointment_date}`;
    return {
      id,
      user_id,
      type,
      title,
      message: change.reason
        ? `${describe(details)} Reason: ${change.reason}`
        : describe(details),
      data: {
        appointment_id: appointment.id,
        clinic_id: appointment.clinic_id,
        clinic_name: appointment.clinic.name,
        pet_name: appointment.pet.name,
        service_name: appointment.service_name_snapshot,
        appointment_date: appointment.appointment_date,
        ...(change.reason ? { reason: change.reason } : {}),
      },
      ...readState(isRead, change.created_at),
    };
  };

  const created = (id: string, key: AppointmentSeedKey, isRead: boolean) =>
    forAppointment(
      id,
      clinicAdminId,
      key,
      S.PENDING,
      T.APPOINTMENT_CREATED,
      isRead,
      'New appointment request',
      (details) => `New appointment request for ${details}.`,
    );

  const confirmed = (id: string, key: AppointmentSeedKey, isRead: boolean) =>
    forAppointment(
      id,
      customerId,
      key,
      S.CONFIRMED,
      T.APPOINTMENT_CONFIRMED,
      isRead,
      'Appointment confirmed',
      (details) => `Your appointment for ${details} has been confirmed.`,
    );

  const systemAnnouncement = (
    id: string,
    user_id: string,
    isRead: boolean,
  ): NotificationFixture => ({
    id,
    user_id,
    type: T.SYSTEM_ANNOUNCEMENT,
    title: 'Welcome to PetCare',
    message:
      'Notifications are now available. Appointment updates and announcements will appear here.',
    data: null,
    ...readState(isRead, new Date(now.getTime() - 24 * HOUR_MS)),
  });

  const { clinic_id, clinic } = findAppointment('PENDING');

  return [
    // CUSTOMER
    confirmed('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a01', 'CONFIRMED', false),
    forAppointment(
      '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a02',
      customerId,
      'REJECTED',
      S.REJECTED,
      T.APPOINTMENT_REJECTED,
      false,
      'Appointment rejected',
      (details) => `Your appointment for ${details} has been rejected.`,
    ),
    confirmed('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a03', 'COMPLETED', true),
    forAppointment(
      '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a04',
      customerId,
      'COMPLETED',
      S.COMPLETED,
      T.APPOINTMENT_COMPLETED,
      true,
      'Appointment completed',
      (details) => `Your appointment for ${details} has been completed.`,
    ),
    {
      id: '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a05',
      user_id: customerId,
      type: T.CLINIC_ANNOUNCEMENT,
      title: 'Holiday opening hours',
      message: `${clinic.name} will close early at 5 PM during the holiday week.`,
      data: { clinic_id, clinic_name: clinic.name },
      ...readState(false, new Date(now.getTime() - 6 * HOUR_MS)),
    },
    systemAnnouncement(
      '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a06',
      customerId,
      true,
    ),

    // CLINIC_ADMIN
    created('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a07', 'PENDING', false),
    created('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a08', 'CONFIRMED', true),
    created('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a09', 'REJECTED', true),
    created('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a10', 'CANCELLED', true),
    created('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a11', 'COMPLETED', true),
    // The customer cancelled this one, so only the clinic is notified.
    forAppointment(
      '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a12',
      clinicAdminId,
      'CANCELLED',
      S.CANCELLED,
      T.APPOINTMENT_CANCELLED,
      false,
      'Appointment cancelled',
      (details) => `The customer cancelled the appointment for ${details}.`,
    ),
    systemAnnouncement(
      '9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a13',
      clinicAdminId,
      false,
    ),

    // ADMIN
    systemAnnouncement('9e2a4c6b-5d7f-4e8a-a1b3-4c5d6e7f8a14', adminId, false),
  ];
}

export default class NotificationSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const recipients = {
      customerId: await findUserId(
        dataSource,
        'SEED_CUSTOMER_EMAIL',
        RoleEnum.CUSTOMER,
      ),
      clinicAdminId: await findUserId(
        dataSource,
        'SEED_PARTNER_EMAIL',
        RoleEnum.CLINIC_ADMIN,
      ),
      adminId: await findUserId(dataSource, 'SEED_ADMIN_EMAIL', RoleEnum.ADMIN),
    };

    const appointments = await dataSource
      .getRepository(AppointmentEntity)
      .find({
        where: { id: In(Object.values(APPOINTMENT_SEED_IDS)) },
        relations: { clinic: true, pet: true, status_histories: true },
        // A soft-deleted demo pet or clinic must not break reseeding.
        withDeleted: true,
      });

    // orIgnore keeps existing rows as they are, so a notification that was
    // already read stays read.
    await dataSource
      .getRepository(NotificationEntity)
      .createQueryBuilder()
      .insert()
      .values(buildNotificationFixtures(recipients, appointments))
      .orIgnore()
      .execute();
  }
}
