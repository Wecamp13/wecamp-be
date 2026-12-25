import type { I18nService } from 'nestjs-i18n';
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import { NotificationEntity } from './entities/notification.entity.js';
import { NotificationTypeEnum } from './enums/notification-type.enum.js';
import {
  type NotificationContent,
  NotificationsService,
} from './notifications.service.js';

// Compile the real PostgreSQL statements without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

describe('NotificationsService.createForRecipients', () => {
  const sql =
    vi.fn<
      (query: string, params?: unknown) => Promise<{ records: object[] }>
    >();
  let service: NotificationsService;

  const confirmed: NotificationContent = {
    type: NotificationTypeEnum.APPOINTMENT_CONFIRMED,
    title: 'Appointment confirmed',
    message: 'Your appointment has been confirmed.',
    data: { appointment_id: 'appointment-1' },
  };
  const announcement: NotificationContent = {
    type: NotificationTypeEnum.SYSTEM_ANNOUNCEMENT,
    title: 'Maintenance',
    message: 'Tonight at 22:00.',
    data: null,
  };

  beforeAll(async () => {
    const db = new TestDataSource({
      type: 'postgres',
      entities: getMetadataArgsStorage().tables.map((table) => table.target),
    });
    await db.prepare();
    const runner = db.createQueryRunner();
    vi.spyOn(runner, 'query').mockImplementation(sql);
    vi.spyOn(db, 'createQueryRunner').mockReturnValue(runner);
    service = new NotificationsService(
      db.getRepository(NotificationEntity),
      {} as I18nService,
    );
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  const alreadyNotified = (...userIds: string[]) =>
    sql.mockImplementation((query) =>
      Promise.resolve({
        records: query.startsWith('SELECT')
          ? userIds.map((id) => ({
              notification_id: `notification-of-${id}`,
              notification_user_id: id,
            }))
          : [],
      }),
    );

  beforeEach(() => {
    sql.mockReset();
    alreadyNotified();
  });

  const inserts = () =>
    sql.mock.calls
      .filter(([query]) => query.startsWith('INSERT'))
      .map(([, params]) => params as unknown[]);

  it('creates one record per recipient, listing a repeated recipient once', async () => {
    await expect(
      service.createForRecipients(['user-1', 'user-2', 'user-1'], confirmed),
    ).resolves.toBe(2);

    expect(inserts()).toHaveLength(1);
    const [params] = inserts();
    expect(params.filter((p) => p === 'user-1')).toHaveLength(1);
    expect(params.filter((p) => p === 'user-2')).toHaveLength(1);
    expect(params.filter((p) => p === confirmed.title)).toHaveLength(2);
  });

  it('stores the content as given and leaves the notification unread', async () => {
    await service.createForRecipients(['user-1'], confirmed);

    const [query, params] = sql.mock.calls.find(([text]) =>
      text.startsWith('INSERT'),
    )!;
    // is_read and read_at are left to the column defaults: unread.
    expect(query).toContain(
      '("id", "user_id", "type", "title", "message", "data", "is_read", "read_at", "created_at") VALUES (DEFAULT, $1, $2, $3, $4, $5, DEFAULT, DEFAULT, DEFAULT)',
    );
    expect(params).toEqual([
      'user-1',
      confirmed.type,
      confirmed.title,
      confirmed.message,
      JSON.stringify(confirmed.data),
    ]);
  });

  it('looks for the same type and the same appointment', async () => {
    await service.createForRecipients(['user-1', 'user-2'], confirmed);

    const [query, params] = sql.mock.calls[0];
    expect(query).toContain(
      `WHERE "notification"."user_id" IN ($1, $2) AND "notification"."type" = $3 AND "notification"."data" ->> 'appointment_id' = $4`,
    );
    expect(params).toEqual([
      'user-1',
      'user-2',
      'APPOINTMENT_CONFIRMED',
      'appointment-1',
    ]);
  });

  it('skips a recipient who was already notified', async () => {
    alreadyNotified('user-1');
    await expect(
      service.createForRecipients(['user-1', 'user-2'], confirmed),
    ).resolves.toBe(1);
    expect(inserts()[0]).toContain('user-2');
    expect(inserts()[0]).not.toContain('user-1');
  });

  it('creates nothing when the event is repeated', async () => {
    alreadyNotified('user-1');
    await expect(
      service.createForRecipients(['user-1'], confirmed),
    ).resolves.toBe(0);
    expect(inserts()).toEqual([]);
  });

  it('does not look for duplicates without an appointment', async () => {
    alreadyNotified('user-1');
    await expect(
      service.createForRecipients(['user-1'], announcement),
    ).resolves.toBe(1);
    expect(sql).toHaveBeenCalledOnce();
    expect(inserts()).toHaveLength(1);
  });

  it('runs no query without recipients', async () => {
    await expect(service.createForRecipients([], confirmed)).resolves.toBe(0);
    expect(sql).not.toHaveBeenCalled();
  });
});
