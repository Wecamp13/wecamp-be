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
import { ClinicNotificationsController } from './clinic-notifications.controller.js';
import { NotificationEntity } from './entities/notification.entity.js';
import { NotificationsService } from './notifications.service.js';

// Compile the real PostgreSQL statements without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

describe('POST /api/clinics/:clinicId/notifications', () => {
  const secret = 'clinic-notification-test-only';
  const jwt = new JwtService({ secret });
  const sender = '11111111-1111-4111-8111-111111111111';
  const clinicId = '22222222-2222-4222-8222-222222222222';
  const customer = '33333333-3333-4333-8333-333333333333';
  const otherCustomer = 'abcdefab-4444-4444-8444-abcdefabcdef';
  const body = { title: 'Holiday hours', message: 'Closed on 1 January.' };
  const clinicData = JSON.stringify({
    clinic_id: clinicId,
    clinic_name: 'Sunrise Pet Clinic',
  });

  const sql =
    vi.fn<
      (
        query: string,
        params?: unknown,
      ) => Promise<{ records: object[]; raw?: object[] }>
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
      controllers: [ClinicNotificationsController],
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

  // What the database answers: the assigned clinic, if any, and how many of the
  // wanted recipients the INSERT found to be active customers.
  const database = ({
    clinic = true,
    active = true,
    created = 0,
  }: { clinic?: boolean; active?: boolean; created?: number } = {}) =>
    sql.mockImplementation((query) => {
      if (query.startsWith('INSERT')) {
        return Promise.resolve({
          records: [],
          raw: Array.from({ length: created }, () => ({ id: customer })),
        });
      }
      const assigned = clinic && query.includes('FROM "clinics"');
      return Promise.resolve({
        records: assigned
          ? [
              {
                clinic_id: clinicId,
                clinic_name: 'Sunrise Pet Clinic',
                clinic_is_active: active,
              },
            ]
          : [],
      });
    });

  beforeEach(() => {
    sql.mockReset();
    database();
  });

  const post = (payload: object, ...roles: string[]) =>
    request(app.getHttpServer())
      .post(`/api/clinics/${clinicId}/notifications`)
      .auth(jwt.sign({ sub: sender, roles, jti: 'test' }), { type: 'bearer' })
      .send(payload);

  const statements = () => sql.mock.calls.map(([query]) => query);
  const inserts = () =>
    sql.mock.calls.filter(([query]) => query.startsWith('INSERT'));

  const insertSql = (extraCondition = '') =>
    'INSERT INTO "notifications"("user_id", "type", "title", "message", "data") ' +
    'SELECT "recipient"."id" AS "recipient_id", $1, $2, $3, CAST($4 AS jsonb) FROM "users" "recipient" ' +
    'WHERE ( "recipient"."is_active" = true AND ' +
    'EXISTS (SELECT 1 FROM "appointments" "appointment" WHERE "appointment"."requested_by" = "recipient"."id" AND "appointment"."clinic_id" = $5)' +
    `${extraCondition} ) AND ( "recipient"."deleted_at" IS NULL ) RETURNING id`;

  it.each([2, 0])(
    'sends one CLINIC_ANNOUNCEMENT to every customer without recipient_ids and returns %i',
    async (created) => {
      database({ created });
      const res = await post(body, 'CLINIC_ADMIN').expect(201);
      expect((res.body as { data: object }).data).toEqual({
        created_count: created,
      });

      // Only active, non-deleted customers. EXISTS, not a join, which would give
      // a customer with several appointments several records. No condition on the
      // appointment status. is_read is left to its default: unread.
      expect(inserts()).toHaveLength(1);
      const [query, params] = inserts()[0];
      expect(query).toBe(insertSql());
      expect(params).toEqual([
        'CLINIC_ANNOUNCEMENT',
        body.title,
        body.message,
        clinicData,
        clinicId,
      ]);
      expect(statements().at(-1)).toBe('COMMIT');
    },
  );

  it('sends only to the selected customers', async () => {
    database({ created: 2 });
    const res = await post(
      { ...body, recipient_ids: [customer, otherCustomer] },
      'CLINIC_ADMIN',
    ).expect(201);
    expect(res.body).toMatchObject({ data: { created_count: 2 } });
    const [query, params] = inserts()[0];
    expect(query).toBe(insertSql(' AND "recipient"."id" IN ($6, $7)'));
    expect((params as unknown[]).slice(5)).toEqual([customer, otherCustomer]);
  });

  it('counts a repeated recipient once, whatever the case of the id', async () => {
    database({ created: 1 });
    const res = await post(
      {
        ...body,
        recipient_ids: [
          otherCustomer,
          otherCustomer,
          otherCustomer.toUpperCase(),
        ],
      },
      'CLINIC_ADMIN',
    ).expect(201);
    expect(res.body).toMatchObject({ data: { created_count: 1 } });
    expect((inserts()[0][1] as unknown[]).slice(5)).toEqual([otherCustomer]);
  });

  it('trims the title and the message', async () => {
    await post(
      { title: '  Holiday hours ', message: '\n Closed. ' },
      'CLINIC_ADMIN',
    ).expect(201);
    expect((inserts()[0][1] as unknown[]).slice(1, 3)).toEqual([
      'Holiday hours',
      'Closed.',
    ]);
  });

  it.each([
    [
      'en',
      'One or more recipients are not active customers of this clinic. No notification was sent.',
    ],
    [
      'vi',
      'Có người nhận không phải là khách hàng đang hoạt động của phòng khám. Chưa gửi thông báo nào.',
    ],
  ])(
    'answers 422 in %s and undoes everything when a recipient is not a customer',
    async (language, message) => {
      // One of the two belongs to another clinic, is inactive or is deleted.
      database({ created: 1 });
      const res = await post(
        { ...body, recipient_ids: [customer, otherCustomer] },
        'CLINIC_ADMIN',
      )
        .set('Accept-Language', language)
        .expect(422);
      expect(res.body).toMatchObject({ message, error: 'INVALID_RECIPIENT' });
      expect(statements().at(-1)).toBe('ROLLBACK');
      expect(statements()).not.toContain('COMMIT');
    },
  );

  it.each([
    ['en', 'Clinic not found.'],
    ['vi', 'Không tìm thấy phòng khám.'],
  ])(
    'answers the same 404 in %s for a missing clinic and one the sender is not assigned to',
    async (language, message) => {
      database({ clinic: false });
      const res = await post(body, 'CLINIC_ADMIN')
        .set('Accept-Language', language)
        .expect(404);
      expect(res.body).toMatchObject({ message });

      // One query decides both cases, so the answers cannot differ.
      expect(sql).toHaveBeenCalledOnce();
      const [query, params] = sql.mock.calls[0];
      expect(query).toContain(
        'INNER JOIN "clinic_admins" "assignment" ON "assignment"."clinic_id" = "clinic"."id" AND "assignment"."user_id" = $1 ' +
          'WHERE ( "clinic"."id" = $2 ) AND ( "clinic"."deleted_at" IS NULL )',
      );
      expect(params).toEqual([sender, clinicId]);
    },
  );

  it('requires the assignment from an ADMIN who is also a CLINIC_ADMIN', async () => {
    database({ clinic: false });
    await post(body, 'ADMIN', 'CLINIC_ADMIN').expect(404);
    expect(inserts()).toEqual([]);
  });

  it.each([
    ['en', 'This clinic is inactive, so it cannot send notifications.'],
    ['vi', 'Phòng khám đã ngừng hoạt động nên không thể gửi thông báo.'],
  ])(
    'answers 422 in %s and creates nothing for an inactive clinic',
    async (language, message) => {
      database({ active: false });
      const res = await post(body, 'CLINIC_ADMIN')
        .set('Accept-Language', language)
        .expect(422);
      expect(res.body).toMatchObject({ message, error: 'CLINIC_INACTIVE' });
      expect(inserts()).toEqual([]);
    },
  );

  const recipientsMessage = [
    'Select at least one valid recipient.',
    'Vui lòng chọn ít nhất một người nhận hợp lệ.',
  ];

  it.each<[string, object, string[]]>([
    [
      'a missing title',
      { title: undefined },
      ['Enter a title.', 'Vui lòng nhập tiêu đề.'],
    ],
    [
      'a blank title',
      { title: '   ' },
      ['Enter a title.', 'Vui lòng nhập tiêu đề.'],
    ],
    [
      'a missing message',
      { message: undefined },
      ['Enter a message.', 'Vui lòng nhập nội dung.'],
    ],
    [
      'a blank message',
      { message: ' \n ' },
      ['Enter a message.', 'Vui lòng nhập nội dung.'],
    ],
    // None of these may be read as "send to every customer".
    ['an empty list', { recipient_ids: [] }, recipientsMessage],
    ['a null list', { recipient_ids: null }, recipientsMessage],
    [
      'recipients that are not a list',
      { recipient_ids: customer },
      recipientsMessage,
    ],
    [
      'an invalid id among valid ones',
      { recipient_ids: [customer, 'not-a-uuid'] },
      recipientsMessage,
    ],
    ['a null id', { recipient_ids: [null] }, recipientsMessage],
    [
      'a misspelled recipient_ids',
      { recipient_id: [customer] },
      [
        'Field recipient_id is not allowed.',
        'Trường recipient_id không được phép gửi.',
      ],
    ],
  ])(
    'rejects %s in en and vi without querying',
    async (_case, change, [english, vietnamese]) => {
      for (const [language, message] of [
        ['en', english],
        ['vi', vietnamese],
      ]) {
        const res = await post({ ...body, ...change }, 'CLINIC_ADMIN')
          .set('Accept-Language', language)
          .expect(400);
        expect((res.body as { message: string[] }).message).toEqual([message]);
      }
      expect(sql).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['recipient_ids', customer],
    ['recipient_ids[]', customer],
    ['status', 'PENDING'],
  ])(
    'refuses the %s query parameter in en and vi instead of notifying every customer',
    async (name, value) => {
      for (const [language, message] of [
        ['en', `Query parameter ${name} is not allowed.`],
        ['vi', `Không được dùng tham số truy vấn ${name}.`],
      ]) {
        const res = await post(body, 'CLINIC_ADMIN')
          .query({ [name]: value })
          .set('Accept-Language', language)
          .expect(400);
        expect((res.body as { message: string[] }).message).toEqual([message]);
      }
      expect(sql).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['en', 'The clinic ID is invalid.'],
    ['vi', 'ID phòng khám không hợp lệ.'],
  ])(
    'rejects an invalid clinic id in %s without querying',
    async (language, message) => {
      const res = await request(app.getHttpServer())
        .post('/api/clinics/not-a-uuid/notifications')
        .auth(jwt.sign({ sub: sender, roles: ['CLINIC_ADMIN'], jti: 'test' }), {
          type: 'bearer',
        })
        .set('Accept-Language', language)
        .send(body)
        .expect(400);
      expect(res.body).toMatchObject({ message });
      expect(sql).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a CUSTOMER', ['CUSTOMER']],
    ['an ADMIN', ['ADMIN']],
    ['an account without roles', []],
  ])('refuses %s', async (_case, roles) => {
    await post(body, ...roles).expect(403);
    expect(sql).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    await request(app.getHttpServer())
      .post(`/api/clinics/${clinicId}/notifications`)
      .send(body)
      .expect(401);
    expect(sql).not.toHaveBeenCalled();
  });
});
