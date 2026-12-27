import { fileURLToPath } from 'node:url';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { NotificationEntity } from './entities/notification.entity.js';
import { NotificationTypeEnum } from './enums/notification-type.enum.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

// Compile the real PostgreSQL joins and predicates without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

describe('/api/notifications', () => {
  const secret = 'notification-test-only';
  const jwt = new JwtService({ secret });
  const viewer = '11111111-1111-4111-8111-111111111111';
  const otherUser = '22222222-2222-4222-8222-222222222222';
  const notificationId = '33333333-3333-4333-8333-333333333333';
  const sql =
    vi.fn<
      (
        query: string,
        params?: unknown,
      ) => Promise<{ records: object[]; raw?: object[]; affected?: number }>
    >();
  let app: INestApplication<App>;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', secret);
    const db = new TestDataSource({
      type: 'postgres',
      entities: getMetadataArgsStorage().tables.map((table) => table.target),
    });
    await db.prepare();
    const runner = db.createQueryRunner();
    vi.spyOn(runner, 'query').mockImplementation(sql);
    vi.spyOn(db, 'createQueryRunner').mockReturnValue(runner);
    const module = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        I18nModule.forRoot({
          fallbackLanguage: 'en',
          loaderOptions: {
            path: fileURLToPath(new URL('../../../i18n', import.meta.url)),
          },
          resolvers: [AcceptLanguageResolver],
        }),
      ],
      controllers: [NotificationsController],
      providers: [
        NotificationsService,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
        {
          provide: getRepositoryToken(NotificationEntity),
          useValue: db.getRepository(NotificationEntity),
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    sql.mockReset().mockResolvedValue({ records: [] });
  });

  const get = (...roles: string[]) =>
    request(app.getHttpServer())
      .get('/api/notifications')
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });

  // Both queries must carry the same conditions, or the total and the items disagree.
  const calls = () => {
    expect(sql).toHaveBeenCalledTimes(2);
    const count = sql.mock.calls.find(([query]) => query.includes('COUNT('))!;
    const page = sql.mock.calls.find(([query]) => !query.includes('COUNT('))!;
    return { page, both: [count, page] };
  };

  const whereOf = (query: string) =>
    (query.split(' WHERE ')[1] ?? '').split(' ORDER BY ')[0].trim();

  const itemsOf = (res: { body: unknown }) =>
    (res.body as { data: { items: object[] } }).data.items;

  const returnRow = (row: object) =>
    sql.mockImplementation((query) =>
      Promise.resolve({
        records: query.includes('COUNT(') ? [{ cnt: '1' }] : [row],
      }),
    );

  const storedRow = {
    notification_id: notificationId,
    notification_user_id: otherUser,
    notification_type: 'SYSTEM_ANNOUNCEMENT',
    notification_title: 'Maintenance',
    notification_message: 'Tonight at 22:00.',
    notification_data: null,
    notification_is_read: false,
    notification_read_at: null,
    notification_created_at: new Date('2026-12-24T03:00:00.000Z'),
  };

  const publicItem = {
    id: notificationId,
    type: 'SYSTEM_ANNOUNCEMENT',
    title: 'Maintenance',
    message: 'Tonight at 22:00.',
    data: null,
    is_read: false,
    read_at: null,
    created_at: '2026-12-24T03:00:00.000Z',
  };

  it('requires authentication', async () => {
    await request(app.getHttpServer()).get('/api/notifications').expect(401);
    expect(sql).not.toHaveBeenCalled();
  });

  it('returns an empty first page, newest first, by default', async () => {
    const res = await get('CUSTOMER').expect(200);
    expect(res.body).toMatchObject({
      code: 200,
      data: {
        items: [],
        meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
      },
    });
    expect(calls().page[0]).toContain(
      'ORDER BY "notification"."created_at" DESC, "notification"."id" DESC LIMIT 10',
    );
  });

  it.each([
    ['CUSTOMER', ['CUSTOMER']],
    ['CLINIC_ADMIN', ['CLINIC_ADMIN']],
    ['CUSTOMER and CLINIC_ADMIN', ['CUSTOMER', 'CLINIC_ADMIN']],
    ['an unknown role', ['OTHER']],
  ])(
    'limits %s to their own notifications in both the items and the total',
    async (_case, roles) => {
      await get(...roles).expect(200);
      for (const [query, params] of calls().both) {
        expect(whereOf(query)).toBe('"notification"."user_id" = $1');
        expect(query).not.toContain('"users"');
        expect(params).toEqual([viewer]);
      }
    },
  );

  it.each(['CUSTOMER', 'CLINIC_ADMIN'])(
    'keeps the own-notifications condition when a %s sends another user_id',
    async (role) => {
      await get(role).query({ user_id: otherUser }).expect(200);
      for (const [query, params] of calls().both) {
        expect(whereOf(query)).toBe(
          '"notification"."user_id" = $1 AND "notification"."user_id" = $2',
        );
        expect(params).toEqual([viewer, otherUser]);
      }
    },
  );

  it('never shows the recipient to a non-admin', async () => {
    returnRow({ ...storedRow, notification_user_id: viewer });
    const res = await get('CUSTOMER').expect(200);
    expect(res.body).toMatchObject({ data: { meta: { total: 1 } } });
    expect(itemsOf(res)).toEqual([publicItem]);
  });

  it.each([
    ['an ADMIN', ['ADMIN']],
    ['an ADMIN who is also a CUSTOMER', ['CUSTOMER', 'ADMIN']],
  ])('shows %s every notification with its recipient', async (_case, roles) => {
    returnRow({
      ...storedRow,
      recipient_id: otherUser,
      recipient_full_name: 'Linh Tran',
      recipient_email: 'linh@example.com',
    });
    const res = await get(...roles).expect(200);
    expect(itemsOf(res)).toEqual([
      {
        ...publicItem,
        recipient: {
          id: otherUser,
          full_name: 'Linh Tran',
          email: 'linh@example.com',
        },
      },
    ]);
    const { page, both } = calls();
    for (const [query] of both) expect(whereOf(query)).toBe('');
    // A soft-deleted recipient must not drop the row, or items and total disagree.
    expect(page[0]).not.toContain('deleted_at');
    expect(page[0]).not.toContain('phone');
  });

  it('limits a token without a roles claim to its own notifications', async () => {
    await request(app.getHttpServer())
      .get('/api/notifications')
      .auth(jwt.sign({ sub: viewer, jti: 'test' }), { type: 'bearer' })
      .expect(200);
    for (const [query, params] of calls().both) {
      expect(whereOf(query)).toBe('"notification"."user_id" = $1');
      expect(params).toEqual([viewer]);
    }
  });

  it('narrows an ADMIN list by recipient', async () => {
    await get('ADMIN').query({ user_id: otherUser }).expect(200);
    for (const [query, params] of calls().both) {
      expect(whereOf(query)).toBe('"notification"."user_id" = $1');
      expect(params).toEqual([otherUser]);
    }
  });

  it.each(['true', 'false'])('filters by is_read=%s', async (value) => {
    await get('CUSTOMER').query({ is_read: value }).expect(200);
    for (const [query] of calls().both) {
      expect(whereOf(query)).toBe(
        `"notification"."user_id" = $1 AND "notification"."is_read" = ${value}`,
      );
    }
  });

  it('combines the type filter, ordering and paging', async () => {
    sql.mockImplementation((query) =>
      Promise.resolve({
        records: query.includes('COUNT(') ? [{ cnt: '11' }] : [],
      }),
    );
    const res = await get('CUSTOMER')
      .query({
        type: 'APPOINTMENT_CONFIRMED',
        sort_by: 'created_at',
        sort_order: 'ASC',
        page: 3,
        limit: 5,
      })
      .expect(200);
    expect(res.body).toMatchObject({
      data: { meta: { total: 11, page: 3, limit: 5, total_pages: 3 } },
    });
    const { page, both } = calls();
    for (const [query, params] of both) {
      expect(whereOf(query)).toBe(
        '"notification"."user_id" = $1 AND "notification"."type" = $2',
      );
      expect(params).toEqual([viewer, 'APPOINTMENT_CONFIRMED']);
    }
    expect(page[0]).toContain(
      'ORDER BY "notification"."created_at" ASC, "notification"."id" DESC LIMIT 5 OFFSET 10',
    );
  });

  it('accepts the largest page size', async () => {
    await get('CUSTOMER').query({ limit: 100 }).expect(200);
    expect(calls().page[0]).toContain('LIMIT 100');
  });

  it.each([
    'page=0',
    'page=abc',
    // An integer to IsInt, but an OFFSET that PostgreSQL would refuse.
    'page=1e300',
    'limit=0',
    'limit=-1',
    'limit=101',
    'sort_by=title',
    'sort_order=down',
    'is_read=yes',
    'is_read=',
    'is_read=true&is_read=false',
    'type=APPOINTMENT_APPROVED',
    'user_id=me',
    'user_id=',
    'unread=true',
  ])('rejects %s without querying', async (query) => {
    await get('ADMIN').query(query).expect(400);
    expect(sql).not.toHaveBeenCalled();
  });

  const types = Object.values(NotificationTypeEnum).join(', ');

  it.each([
    [
      'page=abc',
      'Page must be a whole number of 1 or more.',
      'Số trang phải là số nguyên từ 1 trở lên.',
    ],
    [
      'page=1.5',
      'Page must be a whole number of 1 or more.',
      'Số trang phải là số nguyên từ 1 trở lên.',
    ],
    [
      'page=0',
      'Page must be a whole number of 1 or more.',
      'Số trang phải là số nguyên từ 1 trở lên.',
    ],
    [
      'page=1e300',
      'Page must be a whole number of 1 or more.',
      'Số trang phải là số nguyên từ 1 trở lên.',
    ],
    [
      'limit=1.5',
      'Limit must be a whole number from 1 to 100.',
      'Số bản ghi mỗi trang phải là số nguyên từ 1 đến 100.',
    ],
    [
      'limit=0',
      'Limit must be a whole number from 1 to 100.',
      'Số bản ghi mỗi trang phải là số nguyên từ 1 đến 100.',
    ],
    [
      'limit=101',
      'Limit must be a whole number from 1 to 100.',
      'Số bản ghi mỗi trang phải là số nguyên từ 1 đến 100.',
    ],
    [
      'sort_by=title',
      'Sort by must be one of created_at.',
      'Chỉ được sắp xếp theo một trong các giá trị created_at.',
    ],
    [
      'sort_order=down',
      'Sort order must be one of ASC, DESC.',
      'Thứ tự sắp xếp phải là một trong các giá trị ASC, DESC.',
    ],
    [
      'is_read=yes',
      'Read status must be true or false.',
      'Trạng thái đã đọc phải là true hoặc false.',
    ],
    [
      'type=x',
      `Type must be one of ${types}.`,
      `Loại thông báo phải là một trong các giá trị ${types}.`,
    ],
    [
      'user_id=me',
      'Select a valid recipient.',
      'Vui lòng chọn người nhận hợp lệ.',
    ],
    [
      'unread=true',
      'Query parameter unread is not allowed.',
      'Không được dùng tham số truy vấn unread.',
    ],
  ])(
    'explains %s with one message in en and vi',
    async (query, english, vietnamese) => {
      for (const [language, message] of [
        ['en', english],
        ['vi', vietnamese],
      ]) {
        const res = await get('CUSTOMER')
          .set('Accept-Language', language)
          .query(query)
          .expect(400);
        // The exact array: a second message would mean one mistake reported twice.
        expect((res.body as { message: string[] }).message).toEqual([message]);
      }
    },
  );

  describe('GET /:id', () => {
    const getOne = (id: string, ...roles: string[]) =>
      request(app.getHttpServer())
        .get(`/api/notifications/${id}`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });

    it.each(['CUSTOMER', 'CLINIC_ADMIN'])(
      'shows a %s their own notification without a recipient',
      async (role) => {
        sql.mockResolvedValue({
          records: [{ ...storedRow, notification_user_id: viewer }],
        });
        const res = await getOne(notificationId, role).expect(200);
        // Still unread: opening the details does not mark it as read.
        expect((res.body as { data: object }).data).toEqual(publicItem);
        expect(sql).toHaveBeenCalledOnce();
        const [query, params] = sql.mock.calls[0];
        expect(query).toMatch(/^SELECT /);
        expect(whereOf(query)).toBe(
          '"notification"."id" = $1 AND "notification"."user_id" = $2',
        );
        expect(params).toEqual([notificationId, viewer]);
      },
    );

    it.each([
      ['an ADMIN', ['ADMIN']],
      ['an ADMIN who is also a CUSTOMER', ['CUSTOMER', 'ADMIN']],
    ])(
      "shows %s another user's notification with its recipient",
      async (_case, roles) => {
        sql.mockResolvedValue({
          records: [
            {
              ...storedRow,
              recipient_id: otherUser,
              recipient_full_name: 'Linh Tran',
              recipient_email: 'linh@example.com',
            },
          ],
        });
        const res = await getOne(notificationId, ...roles).expect(200);
        expect((res.body as { data: object }).data).toEqual({
          ...publicItem,
          recipient: {
            id: otherUser,
            full_name: 'Linh Tran',
            email: 'linh@example.com',
          },
        });
        expect(sql).toHaveBeenCalledOnce();
        const [query, params] = sql.mock.calls[0];
        expect(whereOf(query)).toBe('"notification"."id" = $1');
        expect(params).toEqual([notificationId]);
        // A soft-deleted recipient must not hide the notification.
        expect(query).not.toContain('deleted_at');
        expect(query).not.toContain('phone');
      },
    );

    it.each([
      ['CUSTOMER', 'en', 'Notification not found.'],
      ['CUSTOMER', 'vi', 'Không tìm thấy thông báo.'],
      ['ADMIN', 'en', 'Notification not found.'],
    ])(
      'answers 404 to a %s in %s when nothing in their scope matches',
      async (role, language, message) => {
        const res = await getOne(notificationId, role)
          .set('Accept-Language', language)
          .expect(404);
        expect(res.body).toMatchObject({ message });
      },
    );

    it.each([
      ['no roles claim', { sub: viewer }],
      ['no subject', { roles: ['CUSTOMER'] }],
    ])(
      'keeps the owner condition for a token with %s',
      async (_case, claims) => {
        await request(app.getHttpServer())
          .get(`/api/notifications/${notificationId}`)
          .auth(jwt.sign({ ...claims, jti: 'test' }), { type: 'bearer' })
          .expect(404);
        expect(whereOf(sql.mock.calls[0][0])).toBe(
          '"notification"."id" = $1 AND "notification"."user_id" = $2',
        );
      },
    );

    it.each([
      ['en', 'Invalid notification ID.'],
      ['vi', 'ID thông báo không hợp lệ.'],
    ])(
      'rejects an invalid id in %s without querying',
      async (language, message) => {
        const res = await getOne('not-a-uuid', 'CUSTOMER')
          .set('Accept-Language', language)
          .expect(400);
        expect(res.body).toMatchObject({ message });
        expect(sql).not.toHaveBeenCalled();
      },
    );

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .get(`/api/notifications/${notificationId}`)
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });

  describe('POST /', () => {
    const third = 'abcdefab-4444-4444-8444-abcdefabcdef';
    const body = {
      title: 'Maintenance',
      message: 'Tonight at 22:00.',
      recipient_ids: [otherUser, third],
    };

    const post = (payload: object, ...roles: string[]) =>
      request(app.getHttpServer())
        .post('/api/notifications')
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    const activeUsers = (count: number) =>
      sql.mockImplementation((query) =>
        Promise.resolve({
          records: query.includes('COUNT(') ? [{ cnt: String(count) }] : [],
        }),
      );

    const inserts = () =>
      sql.mock.calls.filter(([query]) => query.startsWith('INSERT'));

    it('creates one SYSTEM_ANNOUNCEMENT per recipient in a single statement', async () => {
      activeUsers(2);
      const res = await post(body, 'ADMIN').expect(201);
      expect((res.body as { data: object }).data).toEqual({ created_count: 2 });

      expect(sql).toHaveBeenCalledTimes(2);
      const [[count, countParams], [insert, insertParams]] = sql.mock.calls;
      expect(count).toContain('FROM "users"');
      expect(count).toContain('"is_active" = $3');
      expect(count).toContain('"deleted_at" IS NULL');
      expect(countParams).toEqual([otherUser, third, true]);
      expect(insert).toMatch(/^INSERT INTO "notifications"/);
      expect(insertParams).toEqual(
        [otherUser, third].flatMap((id) => [
          id,
          'SYSTEM_ANNOUNCEMENT',
          body.title,
          body.message,
          null,
        ]),
      );
    });

    it('notifies a repeated recipient once, whatever the case of the id', async () => {
      activeUsers(1);
      const res = await post(
        { ...body, recipient_ids: [third, third, third.toUpperCase()] },
        'ADMIN',
      ).expect(201);
      expect(res.body).toMatchObject({ data: { created_count: 1 } });
      expect(sql.mock.calls[0][1]).toEqual([third, true]);
      expect(inserts()).toHaveLength(1);
    });

    it('trims the title and the message', async () => {
      activeUsers(1);
      await post(
        {
          title: '  Maintenance ',
          message: '\n Tonight. ',
          recipient_ids: [third],
        },
        'ADMIN',
      ).expect(201);
      expect(inserts()[0][1]).toEqual([
        third,
        'SYSTEM_ANNOUNCEMENT',
        'Maintenance',
        'Tonight.',
        null,
      ]);
    });

    it.each([
      [
        'en',
        'One or more recipients do not exist or are inactive. No notification was sent.',
      ],
      [
        'vi',
        'Có người nhận không tồn tại hoặc đã ngừng hoạt động. Chưa gửi thông báo nào.',
      ],
    ])(
      'answers 422 in %s and creates nothing when one of the recipients is not an active user',
      async (language, message) => {
        activeUsers(1);
        const res = await post(body, 'ADMIN')
          .set('Accept-Language', language)
          .expect(422);
        expect(res.body).toMatchObject({ message, error: 'INVALID_RECIPIENT' });
        expect(inserts()).toEqual([]);
      },
    );

    it.each<[string, object, string]>([
      ['a missing title', { title: undefined }, 'Enter a title.'],
      ['a blank title', { title: '   ' }, 'Enter a title.'],
      ['a title that is not text', { title: 5 }, 'Enter a title.'],
      ['a missing message', { message: undefined }, 'Enter a message.'],
      ['a blank message', { message: ' \n ' }, 'Enter a message.'],
      [
        'missing recipients',
        { recipient_ids: undefined },
        'Select at least one valid recipient.',
      ],
      [
        'no recipients',
        { recipient_ids: [] },
        'Select at least one valid recipient.',
      ],
      [
        'recipients that are not a list',
        { recipient_ids: otherUser },
        'Select at least one valid recipient.',
      ],
      [
        'an invalid id among valid ones',
        { recipient_ids: [otherUser, 'not-a-uuid'] },
        'Select at least one valid recipient.',
      ],
      [
        'a null id',
        { recipient_ids: [null] },
        'Select at least one valid recipient.',
      ],
      ['an unknown field', { type: 'X' }, 'Field type is not allowed.'],
    ])('rejects %s without querying', async (_case, change, message) => {
      const res = await post({ ...body, ...change }, 'ADMIN')
        .set('Accept-Language', 'en')
        .expect(400);
      expect(JSON.stringify(res.body)).toContain(message);
      expect(sql).not.toHaveBeenCalled();
    });

    it('translates validation messages to Vietnamese', async () => {
      const res = await post({}, 'ADMIN')
        .set('Accept-Language', 'vi')
        .expect(400);
      const text = JSON.stringify(res.body);
      expect(text).toContain('Vui lòng nhập tiêu đề.');
      expect(text).toContain('Vui lòng nhập nội dung.');
      expect(text).toContain('Vui lòng chọn ít nhất một người nhận hợp lệ.');
    });

    it.each(['CUSTOMER', 'CLINIC_ADMIN'])('refuses a %s', async (role) => {
      await post(body, role).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .post('/api/notifications')
        .send(body)
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });

  describe('POST /broadcast', () => {
    const body = { title: 'Maintenance', message: 'Tonight at 22:00.' };

    const broadcast = (payload: object, ...roles: string[]) =>
      request(app.getHttpServer())
        .post('/api/notifications/broadcast')
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    it.each([2, 0])(
      'creates one SYSTEM_ANNOUNCEMENT per active user in a single statement and returns %i',
      async (created) => {
        sql.mockResolvedValue({
          records: [],
          raw: Array.from({ length: created }, () => ({ id: notificationId })),
        });
        const res = await broadcast(body, 'ADMIN').expect(201);
        expect((res.body as { data: object }).data).toEqual({
          created_count: created,
        });

        expect(sql).toHaveBeenCalledOnce();
        const [query, params] = sql.mock.calls[0];
        // Only active, non-deleted users, and no join on roles, which would give
        // a user with several roles several records.
        expect(query).toBe(
          'INSERT INTO "notifications"("user_id", "type", "title", "message", "data") ' +
            'SELECT "recipient"."id" AS "recipient_id", $1, $2, $3, CAST($4 AS jsonb) FROM "users" "recipient" ' +
            'WHERE ( "recipient"."is_active" = true ) AND ( "recipient"."deleted_at" IS NULL ) ' +
            'RETURNING id',
        );
        expect(params).toEqual([
          'SYSTEM_ANNOUNCEMENT',
          body.title,
          body.message,
          null,
        ]);
      },
    );

    it('trims the title and the message', async () => {
      sql.mockResolvedValue({ records: [], raw: [] });
      await broadcast(
        { title: '  Maintenance ', message: '\n Tonight. ' },
        'ADMIN',
      ).expect(201);
      expect(sql.mock.calls[0][1]).toEqual([
        'SYSTEM_ANNOUNCEMENT',
        'Maintenance',
        'Tonight.',
        null,
      ]);
    });

    it.each<[string, object, string, string]>([
      [
        'a missing title',
        { title: undefined },
        'Enter a title.',
        'Vui lòng nhập tiêu đề.',
      ],
      [
        'a blank title',
        { title: '   ' },
        'Enter a title.',
        'Vui lòng nhập tiêu đề.',
      ],
      [
        'a title that is not text',
        { title: 5 },
        'Enter a title.',
        'Vui lòng nhập tiêu đề.',
      ],
      [
        'a missing message',
        { message: undefined },
        'Enter a message.',
        'Vui lòng nhập nội dung.',
      ],
      [
        'a blank message',
        { message: ' \n ' },
        'Enter a message.',
        'Vui lòng nhập nội dung.',
      ],
      [
        // Refused rather than ignored: the caller meant to reach only some users.
        'a list of recipients',
        { recipient_ids: [otherUser] },
        'Field recipient_ids is not allowed.',
        'Trường recipient_ids không được phép gửi.',
      ],
      [
        'an unknown field',
        { type: 'X' },
        'Field type is not allowed.',
        'Trường type không được phép gửi.',
      ],
    ])(
      'rejects %s in en and vi without querying',
      async (_case, change, english, vietnamese) => {
        for (const [language, message] of [
          ['en', english],
          ['vi', vietnamese],
        ]) {
          const res = await broadcast({ ...body, ...change }, 'ADMIN')
            .set('Accept-Language', language)
            .expect(400);
          expect((res.body as { message: string[] }).message).toEqual([
            message,
          ]);
        }
        expect(sql).not.toHaveBeenCalled();
      },
    );

    it.each(['CUSTOMER', 'CLINIC_ADMIN'])('refuses a %s', async (role) => {
      await broadcast(body, role).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .post('/api/notifications/broadcast')
        .send(body)
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });

  const patch = (path: string, ...roles: string[]) =>
    request(app.getHttpServer())
      .patch(`/api/notifications/${path}`)
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });

  const firstReadAt = '2026-12-24T05:00:00.000Z';

  describe('PATCH /:id/read', () => {
    // What the SELECT after the UPDATE finds; the UPDATE itself is asserted by its SQL.
    const stored = (row?: object) =>
      sql.mockImplementation((query) =>
        Promise.resolve(
          query.startsWith('UPDATE')
            ? { records: [], affected: 0 }
            : { records: row ? [row] : [] },
        ),
      );

    const readRow = {
      ...storedRow,
      notification_user_id: viewer,
      notification_is_read: true,
      notification_read_at: new Date(firstReadAt),
    };

    it.each(['CUSTOMER', 'CLINIC_ADMIN', 'ADMIN'])(
      'lets a %s mark only their own notification, without a recipient',
      async (role) => {
        stored(readRow);
        const res = await patch(`${notificationId}/read`, role).expect(200);
        expect((res.body as { data: object }).data).toEqual({
          ...publicItem,
          is_read: true,
          read_at: firstReadAt,
        });
        expect(sql).toHaveBeenCalledTimes(2);
        const [[update, updateParams], [select, selectParams]] = sql.mock.calls;
        // is_read = false keeps the first read_at when the request is repeated.
        expect(update).toBe(
          'UPDATE "notifications" SET "is_read" = $1, "read_at" = now() WHERE "user_id" = $2 AND "is_read" = false AND "id" = $3',
        );
        expect(updateParams).toEqual([true, viewer, notificationId]);
        expect(whereOf(select)).toBe(
          '"notification"."id" = $1 AND "notification"."user_id" = $2',
        );
        expect(selectParams).toEqual([notificationId, viewer]);
      },
    );

    it.each([
      ['en', 'Notification not found.'],
      ['vi', 'Không tìm thấy thông báo.'],
    ])(
      'answers 404 in %s for a missing notification or one of another user, even to an ADMIN',
      async (language, message) => {
        stored();
        const res = await patch(`${notificationId}/read`, 'ADMIN')
          .set('Accept-Language', language)
          .expect(404);
        expect(res.body).toMatchObject({ message });
      },
    );

    it('keeps the owner condition for a token without a subject', async () => {
      stored();
      await request(app.getHttpServer())
        .patch(`/api/notifications/${notificationId}/read`)
        .auth(jwt.sign({ roles: ['CUSTOMER'], jti: 'test' }), {
          type: 'bearer',
        })
        .expect(404);
      for (const [query] of sql.mock.calls) {
        expect(query).toContain('"user_id" = $2');
      }
    });

    it.each([
      ['en', 'Invalid notification ID.'],
      ['vi', 'ID thông báo không hợp lệ.'],
    ])(
      'rejects an invalid id in %s without querying',
      async (lang, message) => {
        const res = await patch('not-a-uuid/read', 'CUSTOMER')
          .set('Accept-Language', lang)
          .expect(400);
        expect(res.body).toMatchObject({ message });
        expect(sql).not.toHaveBeenCalled();
      },
    );

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .patch(`/api/notifications/${notificationId}/read`)
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /read-all', () => {
    it.each([
      ['CUSTOMER', 3],
      ['CLINIC_ADMIN', 3],
      ['ADMIN', 3],
      // A repeated request finds nothing unread and still succeeds.
      ['CUSTOMER', 0],
    ])(
      "marks only a %s's own unread notifications and returns %i",
      async (role, affected) => {
        sql.mockResolvedValue({ records: [], affected });
        const res = await patch('read-all', role).expect(200);
        expect((res.body as { data: object }).data).toEqual({
          updated_count: affected,
        });
        expect(
          sql.mock.calls.map(([query, params]) => [query, params]),
        ).toEqual([
          [
            'UPDATE "notifications" SET "is_read" = $1, "read_at" = now() WHERE "user_id" = $2 AND "is_read" = false',
            [true, viewer],
          ],
        ]);
      },
    );

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .patch('/api/notifications/read-all')
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });

  const del = (path: string, ...roles: string[]) =>
    request(app.getHttpServer())
      .delete(`/api/notifications${path}`)
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });

  describe('DELETE /:id', () => {
    it.each([
      ['an ADMIN', ['ADMIN']],
      ['an ADMIN who is also a CUSTOMER', ['CUSTOMER', 'ADMIN']],
    ])(
      'lets %s delete only the target, whoever received it',
      async (_case, roles) => {
        sql.mockResolvedValue({ records: [], affected: 1 });
        const res = await del(`/${notificationId}`, ...roles).expect(200);
        expect(res.body).toEqual({ code: 200, message: 'Success', data: null });
        expect(
          sql.mock.calls.map(([query, params]) => [query, params]),
        ).toEqual([
          ['DELETE FROM "notifications" WHERE "id" = $1', [notificationId]],
        ]);
      },
    );

    it.each([
      ['en', 'Notification not found.'],
      ['vi', 'Không tìm thấy thông báo.'],
    ])('answers 404 in %s for an unknown id', async (language, message) => {
      sql.mockResolvedValue({ records: [], affected: 0 });
      const res = await del(`/${notificationId}`, 'ADMIN')
        .set('Accept-Language', language)
        .expect(404);
      expect(res.body).toMatchObject({ message });
    });

    it.each([
      ['en', 'Invalid notification ID.'],
      ['vi', 'ID thông báo không hợp lệ.'],
    ])(
      'rejects an invalid id in %s without querying',
      async (language, message) => {
        const res = await del('/not-a-uuid', 'ADMIN')
          .set('Accept-Language', language)
          .expect(400);
        expect(res.body).toMatchObject({ message });
        expect(sql).not.toHaveBeenCalled();
      },
    );
  });

  describe('DELETE /', () => {
    // 0: nothing is left to delete, and the request still succeeds.
    it.each([14, 0])(
      "deletes every user's notifications and returns %i",
      async (affected) => {
        sql.mockResolvedValue({ records: [], affected });
        const res = await del('', 'ADMIN').expect(200);
        expect((res.body as { data: object }).data).toEqual({
          deleted_count: affected,
        });
        expect(sql).toHaveBeenCalledOnce();
        expect(sql.mock.calls[0][0]).toBe('DELETE FROM "notifications"');
      },
    );

    it.each([
      ['user_id', otherUser],
      ['is_read', 'true'],
      ['id', notificationId],
    ])(
      'refuses the %s parameter in en and vi instead of deleting everything',
      async (name, value) => {
        for (const [language, message] of [
          ['en', `Query parameter ${name} is not allowed.`],
          ['vi', `Không được dùng tham số truy vấn ${name}.`],
        ]) {
          const res = await del('', 'ADMIN')
            .query({ [name]: value })
            .set('Accept-Language', language)
            .expect(400);
          expect((res.body as { message: string[] }).message).toEqual([
            message,
          ]);
        }
        expect(sql).not.toHaveBeenCalled();
      },
    );
  });

  describe.each([
    ['DELETE /:id', `/${notificationId}`],
    ['DELETE /', ''],
  ])('%s access', (_endpoint, path) => {
    it.each([
      ['a CUSTOMER', ['CUSTOMER']],
      ['a CLINIC_ADMIN', ['CLINIC_ADMIN']],
      ['an account without roles', []],
    ])('refuses %s', async (_case, roles) => {
      await del(path, ...roles).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .delete(`/api/notifications${path}`)
        .expect(401);
      expect(sql).not.toHaveBeenCalled();
    });
  });
});
