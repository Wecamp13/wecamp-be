import { In } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum as S } from '../../modules/appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { NotificationEntity } from '../../modules/notifications/entities/notification.entity.js';
import type { NotificationData } from '../../modules/notifications/entities/notification.entity.js';
import { NotificationTypeEnum as T } from '../../modules/notifications/enums/notification-type.enum.js';
import { APPOINTMENT_SEED_IDS, findUserId } from './appointment.seed.js';
import {
  createRng,
  deterministicUuid,
  findClinicAdminUsers,
  findCustomerUsers,
  isDemoEnabled,
} from './_seed-helpers.js';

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

    if (isDemoEnabled()) {
      await this.seedBulkNotifications(dataSource);
    }
  }

  private async seedBulkNotifications(dataSource: DataSource): Promise<void> {
    const coreIds = new Set<string>(Object.values(APPOINTMENT_SEED_IDS));
    const appointmentRepo = dataSource.getRepository(AppointmentEntity);
    const allAppointments = await appointmentRepo.find({
      relations: { clinic: true, pet: true, status_histories: true },
      withDeleted: true,
    });
    const bulkAppointments = allAppointments
      .filter((appointment) => !coreIds.has(appointment.id))
      .sort((a, b) => a.id.localeCompare(b.id));

    const assignments = await dataSource
      .getRepository(ClinicAdminEntity)
      .find();
    const adminsByClinic = new Map<string, string[]>();
    for (const assignment of assignments) {
      const list = adminsByClinic.get(assignment.clinic_id) ?? [];
      list.push(assignment.user_id);
      adminsByClinic.set(assignment.clinic_id, list);
    }

    const primaryCustomerEmail = process.env.SEED_CUSTOMER_EMAIL;
    const customerList = await findCustomerUsers(dataSource);
    customerList.sort((a, b) => a.email.localeCompare(b.email));
    const bulkCustomers = customerList.filter(
      (customer) => customer.email !== primaryCustomerEmail,
    );

    const clinicAdmins = await findClinicAdminUsers(dataSource);
    clinicAdmins.sort((a, b) => a.email.localeCompare(b.email));
    const partnerEmail = process.env.SEED_PARTNER_EMAIL;
    const bulkAdmins = clinicAdmins.filter(
      (admin) => admin.email !== partnerEmail,
    );

    const rng = createRng('bulk-notifications');
    const now = Date.now();
    const fixtures: NotificationFixture[] = [];

    const readState = (isRead: boolean, createdAt: Date) => ({
      is_read: isRead,
      read_at: isRead ? new Date(createdAt.getTime() + HOUR_MS) : null,
      created_at: createdAt,
    });

    const baseData = (appointment: AppointmentEntity): NotificationData => ({
      appointment_id: appointment.id,
      clinic_id: appointment.clinic_id,
      clinic_name: appointment.clinic.name,
      pet_name: appointment.pet.name,
      service_name: appointment.service_name_snapshot,
      appointment_date: appointment.appointment_date,
    });

    for (const appointment of bulkAppointments) {
      const change = appointment.status_histories.find(
        (history) => history.new_status === appointment.status,
      );
      const occurredAt = change?.created_at ?? appointment.created_at;
      const details = `${appointment.pet.name} at ${appointment.clinic.name} on ${appointment.appointment_date}`;
      const clinicAdminIds = adminsByClinic.get(appointment.clinic_id) ?? [];

      const pushForRecipient = (
        recipientId: string,
        type: T,
        title: string,
        message: string,
        data: NotificationData,
        idSuffix: string,
      ) => {
        const isRead = rng() < 0.45;
        fixtures.push({
          id: deterministicUuid(
            `notification-${appointment.id}-${recipientId}-${idSuffix}`,
          ),
          user_id: recipientId,
          type,
          title,
          message,
          data,
          ...readState(isRead, occurredAt),
        });
      };

      switch (appointment.status) {
        case S.PENDING:
          for (const adminId of clinicAdminIds) {
            pushForRecipient(
              adminId,
              T.APPOINTMENT_CREATED,
              'New appointment request',
              `New appointment request for ${details}. Review the request and confirm or decline it from your clinic dashboard.`,
              baseData(appointment),
              'created',
            );
          }
          break;
        case S.CONFIRMED:
          pushForRecipient(
            appointment.requested_by,
            T.APPOINTMENT_CONFIRMED,
            'Appointment confirmed',
            `Your appointment for ${details} has been confirmed. Please arrive ten minutes early and bring your pet’s vaccination record if available.`,
            baseData(appointment),
            'confirmed',
          );
          break;
        case S.REJECTED:
          pushForRecipient(
            appointment.requested_by,
            T.APPOINTMENT_REJECTED,
            'Appointment rejected',
            `Your appointment for ${details} has been rejected.${appointment.rejection_reason ? ` Reason: ${appointment.rejection_reason}` : ''} You can request another date from the clinic page.`,
            {
              ...baseData(appointment),
              ...(appointment.rejection_reason
                ? { reason: appointment.rejection_reason }
                : {}),
            },
            'rejected',
          );
          break;
        case S.CANCELLED:
          for (const adminId of clinicAdminIds) {
            pushForRecipient(
              adminId,
              T.APPOINTMENT_CANCELLED,
              'Appointment cancelled',
              `The customer cancelled the appointment for ${details}.${appointment.cancellation_reason ? ` Reason: ${appointment.cancellation_reason}` : ''}`,
              {
                ...baseData(appointment),
                ...(appointment.cancellation_reason
                  ? { reason: appointment.cancellation_reason }
                  : {}),
              },
              'cancelled',
            );
          }
          break;
        case S.COMPLETED:
          pushForRecipient(
            appointment.requested_by,
            T.APPOINTMENT_COMPLETED,
            'Appointment completed',
            `Your appointment for ${details} has been completed. The clinic has added the visit summary to your pet’s medical history.`,
            baseData(appointment),
            'completed',
          );
          break;
      }
    }

    for (const [index, customer] of bulkCustomers.entries()) {
      const createdAt = new Date(
        now - (10 + (index % 20)) * 24 * HOUR_MS,
      );
      const isRead = rng() < 0.5;
      fixtures.push({
        id: deterministicUuid(`notification-welcome-${customer.id}`),
        user_id: customer.id,
        type: T.SYSTEM_ANNOUNCEMENT,
        title: 'Welcome to PetCare',
        message:
          'Your PetCare account is ready. You can request appointments, follow vaccination records, and review your pet’s medical history from your dashboard.',
        data: null,
        ...readState(isRead, createdAt),
      });
    }

    for (const [index, admin] of bulkAdmins.entries()) {
      const createdAt = new Date(now - (5 + (index % 10)) * 24 * HOUR_MS);
      const isRead = rng() < 0.5;
      fixtures.push({
        id: deterministicUuid(`notification-admin-welcome-${admin.id}`),
        user_id: admin.id,
        type: T.SYSTEM_ANNOUNCEMENT,
        title: 'Clinic workspace ready',
        message:
          'Your clinic workspace is active. New appointment requests, schedule changes, and patient updates will appear here.',
        data: null,
        ...readState(isRead, createdAt),
      });
    }

    if (fixtures.length === 0) {
      return;
    }

    const repo = dataSource.getRepository(NotificationEntity);
    const existing = await repo.find({
      select: { id: true },
      where: { id: In(fixtures.map((f) => f.id)) },
    });
    const existingIds = new Set(existing.map((n) => n.id));
    const missing = fixtures.filter((f) => !existingIds.has(f.id));
    if (missing.length > 0) {
      await repo.createQueryBuilder().insert().values(missing).execute();
    }
    console.log(
      `[Seeder] Bulk notifications created: ${missing.length} new rows (${fixtures.length} total)`,
    );
  }
}
