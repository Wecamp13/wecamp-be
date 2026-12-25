import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import {
  NotificationsService,
  type NotificationContent,
} from '../notifications/notifications.service.js';
import { AppointmentNotificationsService } from './appointment-notifications.service.js';
import type { AppointmentTransitionEvent } from './appointment-transition.service.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusEnum as S } from './enums/appointment-status.enum.js';

const APPOINTMENT_ID = 'appointment-1';
const CLINIC_ID = 'clinic-1';
const CUSTOMER = 'customer-1';
const CLINIC_ADMIN = 'clinic-admin-1';
const OTHER_CLINIC_ADMIN = 'clinic-admin-2';
const ADMIN = 'admin-1';
const DETAILS = 'Milo at Sunrise Pet Clinic on 2026-12-30';

// Compile the real PostgreSQL joins and predicates without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

describe('AppointmentNotificationsService', () => {
  let service: AppointmentNotificationsService;
  let clinicAdminIds: string[];

  const findOneOrFail = vi.fn();
  const sql =
    vi.fn<
      (query: string, params?: unknown) => Promise<{ records: object[] }>
    >();
  let db: TestDataSource;
  const createForRecipients =
    vi.fn<(ids: string[], content: NotificationContent) => Promise<number>>();

  beforeAll(async () => {
    db = new TestDataSource({
      type: 'postgres',
      entities: getMetadataArgsStorage().tables.map((table) => table.target),
    });
    await db.prepare();
    const runner = db.createQueryRunner();
    vi.spyOn(runner, 'query').mockImplementation(sql);
    vi.spyOn(db, 'createQueryRunner').mockReturnValue(runner);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    clinicAdminIds = [CLINIC_ADMIN, OTHER_CLINIC_ADMIN];
    findOneOrFail.mockResolvedValue({
      id: APPOINTMENT_ID,
      clinic_id: CLINIC_ID,
      requested_by: CUSTOMER,
      appointment_date: '2026-12-30',
      service_name_snapshot: 'General Check-up',
      clinic: { name: 'Sunrise Pet Clinic' },
      pet: { name: 'Milo' },
    });
    sql.mockImplementation(() =>
      Promise.resolve({
        records: clinicAdminIds.map((id) => ({
          clinic_admin_user_id: id,
          clinic_admin_clinic_id: CLINIC_ID,
        })),
      }),
    );
    createForRecipients.mockResolvedValue(1);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AppointmentNotificationsService,
        {
          provide: getRepositoryToken(AppointmentEntity),
          useValue: { findOneOrFail, manager: db.manager },
        },
        { provide: NotificationsService, useValue: { createForRecipients } },
      ],
    }).compile();
    service = moduleRef.get(AppointmentNotificationsService);
  });

  const event = (
    toStatus: S,
    changedBy: string,
    reason: string | null = null,
  ): AppointmentTransitionEvent => ({
    appointmentId: APPOINTMENT_ID,
    fromStatus: toStatus === S.PENDING ? null : S.PENDING,
    toStatus,
    changedBy,
    reason,
  });

  // Who was notified, and with which message.
  const sent = () =>
    createForRecipients.mock.calls.flatMap(([ids, content]) =>
      ids.map((id) => [id, content.message]),
    );

  it('tells every admin of the clinic about a new request', async () => {
    await service.notify(event(S.PENDING, CUSTOMER));

    expect(createForRecipients).toHaveBeenCalledExactlyOnceWith(
      [CLINIC_ADMIN, OTHER_CLINIC_ADMIN],
      {
        type: 'APPOINTMENT_CREATED',
        title: 'New appointment request',
        message: `New appointment request for ${DETAILS}.`,
        data: {
          appointment_id: APPOINTMENT_ID,
          clinic_id: CLINIC_ID,
          clinic_name: 'Sunrise Pet Clinic',
          pet_name: 'Milo',
          service_name: 'General Check-up',
          appointment_date: '2026-12-30',
        },
      },
    );
  });

  it('looks up only the current admins of this clinic whose account is not deleted', async () => {
    await service.notify(event(S.PENDING, CUSTOMER));

    expect(sql).toHaveBeenCalledOnce();
    const [query, params] = sql.mock.calls[0];
    // A LEFT JOIN would turn a deleted account into NULL and let it through.
    expect(query).toContain('INNER JOIN "users" "user"');
    // Losing the role keeps the clinic_admins row, so the row alone is not enough.
    expect(query).toMatch(
      /INNER JOIN "roles" "role" ON .*"role"\."name" = \$1/,
    );
    expect(query).toContain(
      'WHERE "clinic_admin"."clinic_id" = $2 AND "user"."deleted_at" IS NULL',
    );
    expect(params).toEqual(['CLINIC_ADMIN', CLINIC_ID]);
  });

  it('notifies nobody about a new request when the clinic has no admin', async () => {
    clinicAdminIds = [];
    await service.notify(event(S.PENDING, CUSTOMER));
    expect(sent()).toEqual([]);
  });

  it.each([
    [S.CONFIRMED, 'APPOINTMENT_CONFIRMED', 'Appointment confirmed'],
    [S.REJECTED, 'APPOINTMENT_REJECTED', 'Appointment rejected'],
    [S.COMPLETED, 'APPOINTMENT_COMPLETED', 'Appointment completed'],
  ])('tells only the customer that it was %s', async (status, type, title) => {
    await service.notify(event(status, CLINIC_ADMIN));

    expect(createForRecipients).toHaveBeenCalledExactlyOnceWith(
      [CUSTOMER],
      expect.objectContaining({
        type,
        title,
        message: `Your appointment for ${DETAILS} has been ${status.toLowerCase()}.`,
      }),
    );
  });

  it('puts the reason in the message and in data', async () => {
    await service.notify(event(S.REJECTED, CLINIC_ADMIN, 'Fully booked'));

    const [, content] = createForRecipients.mock.calls[0];
    expect(content.message).toBe(
      `Your appointment for ${DETAILS} has been rejected. Reason: Fully booked`,
    );
    expect(content.data).toMatchObject({ reason: 'Fully booked' });
  });

  describe('when the appointment is cancelled', () => {
    const toCustomer = `Your appointment for ${DETAILS} has been cancelled.`;
    const toClinic = `The appointment for ${DETAILS} has been cancelled.`;
    const byCustomer = `The customer cancelled the appointment for ${DETAILS}.`;

    it('uses the cancelled type and title for everyone', async () => {
      await service.notify(event(S.CANCELLED, ADMIN));
      expect(
        createForRecipients.mock.calls.map(([, { type, title }]) => [
          type,
          title,
        ]),
      ).toEqual([
        ['APPOINTMENT_CANCELLED', 'Appointment cancelled'],
        ['APPOINTMENT_CANCELLED', 'Appointment cancelled'],
      ]);
    });

    it('by the customer: tells the clinic admins only', async () => {
      await service.notify(event(S.CANCELLED, CUSTOMER));
      expect(sent()).toEqual([
        [CLINIC_ADMIN, byCustomer],
        [OTHER_CLINIC_ADMIN, byCustomer],
      ]);
    });

    it('by a clinic admin: tells the customer and the other admins', async () => {
      await service.notify(event(S.CANCELLED, CLINIC_ADMIN));
      expect(sent()).toEqual([
        [CUSTOMER, toCustomer],
        [OTHER_CLINIC_ADMIN, toClinic],
      ]);
    });

    it('by an ADMIN: tells the customer and every clinic admin', async () => {
      await service.notify(event(S.CANCELLED, ADMIN));
      expect(sent()).toEqual([
        [CUSTOMER, toCustomer],
        [CLINIC_ADMIN, toClinic],
        [OTHER_CLINIC_ADMIN, toClinic],
      ]);
    });

    it('at a clinic without admins: tells the customer only', async () => {
      clinicAdminIds = [];
      await service.notify(event(S.CANCELLED, ADMIN));
      expect(sent()).toEqual([[CUSTOMER, toCustomer]]);
    });

    it('notifies a customer who also manages the clinic once', async () => {
      clinicAdminIds = [CUSTOMER, CLINIC_ADMIN];
      await service.notify(event(S.CANCELLED, ADMIN));
      expect(sent()).toEqual([
        [CUSTOMER, toCustomer],
        [CLINIC_ADMIN, toClinic],
      ]);
    });
  });

  it('loads the appointment with its clinic and pet, even if soft-deleted', async () => {
    await service.notify(event(S.CANCELLED, ADMIN));
    expect(findOneOrFail).toHaveBeenCalledExactlyOnceWith({
      where: { id: APPOINTMENT_ID },
      relations: { clinic: true, pet: true },
      withDeleted: true,
    });
  });
});
