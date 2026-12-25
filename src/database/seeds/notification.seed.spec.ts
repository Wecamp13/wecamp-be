import { describe, expect, it } from 'vitest';
import { AppointmentStatusEnum as S } from '../../modules/appointments/enums/appointment-status.enum.js';
import { NotificationTypeEnum as T } from '../../modules/notifications/enums/notification-type.enum.js';
import { APPOINTMENT_SEED_IDS } from './appointment.seed.js';
import { buildNotificationFixtures } from './notification.seed.js';
import type { NotificationSeedAppointment } from './notification.seed.js';

const recipients = {
  customerId: 'customer',
  clinicAdminId: 'clinic-admin',
  adminId: 'admin',
};
const now = new Date('2026-12-24T03:00:00.000Z');

function appointment(
  id: string,
  day: number,
  changes: [S, string | null][],
): NotificationSeedAppointment {
  return {
    id,
    clinic_id: 'clinic',
    appointment_date: '2026-12-27',
    service_name_snapshot: 'Vaccination',
    clinic: { name: 'Sunrise Pet Clinic' },
    pet: { name: 'Luna' },
    status_histories: changes.map(([new_status, reason], index) => ({
      new_status,
      reason,
      created_at: new Date(Date.UTC(2026, 11, day, index)),
    })),
  };
}

const appointments = [
  appointment(APPOINTMENT_SEED_IDS.PENDING, 5, [[S.PENDING, null]]),
  appointment(APPOINTMENT_SEED_IDS.CONFIRMED, 4, [
    [S.PENDING, null],
    [S.CONFIRMED, null],
  ]),
  appointment(APPOINTMENT_SEED_IDS.REJECTED, 3, [
    [S.PENDING, null],
    [S.REJECTED, 'Fully booked.'],
  ]),
  appointment(APPOINTMENT_SEED_IDS.CANCELLED, 2, [
    [S.PENDING, null],
    [S.CANCELLED, 'Schedule conflict.'],
  ]),
  appointment(APPOINTMENT_SEED_IDS.COMPLETED, 1, [
    [S.PENDING, null],
    [S.CONFIRMED, null],
    [S.COMPLETED, null],
  ]),
];

const fixtures = buildNotificationFixtures(recipients, appointments, now);
const receivedBy = (userId: string) =>
  fixtures.filter((fixture) => fixture.user_id === userId);

describe('Notification seed fixtures', () => {
  it('has 14 rows with unique UUIDs that do not change between runs', () => {
    const ids = fixtures.map((fixture) => fixture.id);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    for (const id of ids) {
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
    expect(
      buildNotificationFixtures(recipients, appointments).map((f) => f.id),
    ).toEqual(ids);
  });

  it.each([
    [
      'customer',
      [
        T.APPOINTMENT_CONFIRMED,
        T.APPOINTMENT_REJECTED,
        T.APPOINTMENT_CONFIRMED,
        T.APPOINTMENT_COMPLETED,
        T.CLINIC_ANNOUNCEMENT,
        T.SYSTEM_ANNOUNCEMENT,
      ],
      3,
    ],
    [
      'clinic-admin',
      [
        T.APPOINTMENT_CREATED,
        T.APPOINTMENT_CREATED,
        T.APPOINTMENT_CREATED,
        T.APPOINTMENT_CREATED,
        T.APPOINTMENT_CREATED,
        T.APPOINTMENT_CANCELLED,
        T.SYSTEM_ANNOUNCEMENT,
      ],
      3,
    ],
    ['admin', [T.SYSTEM_ANNOUNCEMENT], 1],
  ])('gives %s the expected types and unread count', (user, types, unread) => {
    const received = receivedBy(user);
    expect(received.map((fixture) => fixture.type)).toEqual(types);
    expect(received.filter((fixture) => !fixture.is_read)).toHaveLength(unread);
  });

  it('sets read_at after created_at only on read rows', () => {
    for (const { is_read, read_at, created_at } of fixtures) {
      if (is_read) {
        expect(read_at?.getTime()).toBeGreaterThan(created_at.getTime());
        expect(read_at?.getTime()).toBeLessThanOrEqual(now.getTime());
      } else {
        expect(read_at).toBeNull();
      }
    }
  });

  it('copies the time and reason from the matching status change', () => {
    const rejected = fixtures.find((f) => f.type === T.APPOINTMENT_REJECTED);
    expect(rejected?.created_at).toEqual(new Date(Date.UTC(2026, 11, 3, 1)));
    expect(rejected?.data).toEqual({
      appointment_id: APPOINTMENT_SEED_IDS.REJECTED,
      clinic_id: 'clinic',
      clinic_name: 'Sunrise Pet Clinic',
      pet_name: 'Luna',
      service_name: 'Vaccination',
      appointment_date: '2026-12-27',
      reason: 'Fully booked.',
    });
    const completed = fixtures.find((f) => f.type === T.APPOINTMENT_COMPLETED);
    expect(completed?.created_at).toEqual(new Date(Date.UTC(2026, 11, 1, 2)));
    expect(completed?.data).not.toHaveProperty('reason');
  });

  it('keeps announcement data free of appointment fields', () => {
    const clinic = fixtures.find((f) => f.type === T.CLINIC_ANNOUNCEMENT);
    expect(clinic?.data).toEqual({
      clinic_id: 'clinic',
      clinic_name: 'Sunrise Pet Clinic',
    });
    for (const fixture of fixtures) {
      if (fixture.type === T.SYSTEM_ANNOUNCEMENT) {
        expect(fixture.data).toBeNull();
      }
    }
  });

  it('fails clearly when an appointment or status change is missing', () => {
    expect(() =>
      buildNotificationFixtures(recipients, appointments.slice(1), now),
    ).toThrow('the PENDING appointment is missing');
    expect(() =>
      buildNotificationFixtures(
        recipients,
        appointments.map((a) => ({ ...a, status_histories: [] })),
        now,
      ),
    ).toThrow('has no');
  });
});
