import { fileURLToPath } from 'node:url';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, getMetadataArgsStorage, QueryFailedError } from 'typeorm';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { PrescriptionItemsController } from './prescription-items.controller.js';
import { PrescriptionsService } from './prescriptions.service.js';

// Compile the real PostgreSQL joins and predicates without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

const CLINIC_SCOPE =
  /EXISTS \(SELECT 1 FROM clinic_admins ca WHERE ca\.clinic_id = "?a"?\."?clinic_id"? AND ca\.user_id = \$1\)/;
const CUSTOMER_SCOPE =
  /"pet"\."owner_user_id" = \$1 AND "a"\."requested_by" = \$1/;

describe('prescriptions/:prescriptionId/items', () => {
  const secret = 'prescription-items-test-only';
  const jwt = new JwtService({ secret });
  const viewer = '11111111-1111-4111-8111-111111111111';
  const recordId = '22222222-2222-4222-8222-222222222222';
  const prescriptionId = '33333333-3333-4333-8333-333333333333';
  const itemId = '44444444-4444-4444-8444-444444444444';
  const itemRow = {
    item_id: itemId,
    item_prescription_id: prescriptionId,
    item_medication_name: 'Amoxicillin',
    item_dosage: '250mg',
    item_frequency: 'twice daily',
    item_duration_days: 7,
    item_instructions: null,
  };
  const sql =
    vi.fn<
      (
        query: string,
        params?: unknown,
      ) => Promise<{ records: object[]; affected?: number }>
    >();
  let app: INestApplication<App>;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', secret);
    const db = new TestDataSource({
      type: 'postgres',
      entities: getMetadataArgsStorage().tables.map((t) => t.target),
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
      controllers: [PrescriptionItemsController],
      providers: [
        PrescriptionsService,
        { provide: getDataSourceToken(), useValue: db },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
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

  const get = (roles: string[], query = {}, id = prescriptionId) =>
    request(app.getHttpServer())
      .get(`/api/prescriptions/${id}/items`)
      .query(query)
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });

  // Answers the access check, the page of items and the count.
  const mockItems = (rows: object[], total: number) =>
    sql.mockImplementation(async (query) => {
      if (!query.includes('FROM "prescription_items"')) {
        return { records: [{ r_id: recordId, p_id: prescriptionId }] };
      }
      return { records: query.includes('COUNT(') ? [{ cnt: total }] : rows };
    });

  const itemsQuery = () =>
    sql.mock.calls.find(([query]) =>
      query.includes('FROM "prescription_items"'),
    );

  it('requires authentication and a supported role', async () => {
    await request(app.getHttpServer())
      .get(`/api/prescriptions/${prescriptionId}/items`)
      .expect(401);
    await get(['OTHER']).expect(403);
    expect(sql).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'CLINIC_ADMIN', 'CUSTOMER'])(
    'returns a page of items to %s with the default query',
    async (role) => {
      mockItems([itemRow], 1);
      const res = await get([role]).expect(200);
      expect(res.body).toEqual({
        code: 200,
        message: 'Success',
        data: {
          items: [
            {
              id: itemId,
              prescription_id: prescriptionId,
              medication_name: 'Amoxicillin',
              dosage: '250mg',
              frequency: 'twice daily',
              duration_days: 7,
              instructions: null,
            },
          ],
          meta: { page: 1, limit: 10, total: 1, total_pages: 1 },
        },
      });
      const [query, params] = itemsQuery()!;
      expect(query).toMatch(
        /ORDER BY "item"\."medication_name" ASC, "item"\."id" ASC LIMIT 10/,
      );
      expect(params).toEqual([prescriptionId]);
    },
  );

  it('returns an empty list for a prescription without items', async () => {
    mockItems([], 0);
    const res = await get(['CUSTOMER']).expect(200);
    expect(res.body.data).toEqual({
      items: [],
      meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
    });
  });

  it('returns an empty list and the real total for a page past the end', async () => {
    mockItems([], 3);
    const res = await get(['ADMIN'], { page: 5, limit: 2 }).expect(200);
    expect(res.body.data).toEqual({
      items: [],
      meta: { page: 5, limit: 2, total: 3, total_pages: 2 },
    });
    expect(itemsQuery()![0]).toMatch(/LIMIT 2 OFFSET 8/);
  });

  it.each(['medication_name', 'dosage', 'frequency', 'duration_days'])(
    'sorts by %s, then by id so equal values keep their order',
    async (sort_by) => {
      mockItems([itemRow], 1);
      await get(['ADMIN'], { sort_by, sort_order: 'DESC' }).expect(200);
      expect(itemsQuery()![0]).toContain(
        `ORDER BY "item"."${sort_by}" DESC, "item"."id" ASC`,
      );
    },
  );

  it.each([
    ['an unknown sort field', { sort_by: 'id' }],
    ['an invalid sort order', { sort_order: 'random' }],
    ['limit=-1', { limit: -1 }],
    ['a limit above 100', { limit: 101 }],
    ['page 0', { page: 0 }],
    ['an unknown parameter', { search: 'Amoxicillin' }],
  ])('rejects %s', async (_case, query) => {
    await get(['ADMIN'], query).expect(400);
    expect(sql).not.toHaveBeenCalled();
  });

  it('rejects an invalid prescription ID', async () => {
    await get(['ADMIN'], {}, 'invalid')
      .expect(400)
      .expect(/The prescription ID is invalid\./);
    expect(sql).not.toHaveBeenCalled();
  });

  it.each([
    ['en', 'Prescription not found.'],
    ['vi', 'Không tìm thấy đơn thuốc.'],
  ])(
    'returns a localized 404 for a missing prescription and reads no items (%s)',
    async (lang, text) => {
      const res = await get(['ADMIN']).set('Accept-Language', lang).expect(404);
      expect(res.body.message).toBe(text);
      expect(sql).toHaveBeenCalledTimes(1);
      const [query, params] = sql.mock.calls[0];
      expect(query).not.toMatch(CLINIC_SCOPE);
      expect(query).not.toMatch(CUSTOMER_SCOPE);
      expect(params).toEqual([prescriptionId]);
    },
  );

  it.each([
    ['clinics a CLINIC_ADMIN is not assigned to', 'CLINIC_ADMIN', CLINIC_SCOPE],
    ["another customer's pet or visit", 'CUSTOMER', CUSTOMER_SCOPE],
  ])('hides items of %s', async (_case, role, scope) => {
    await get([role]).expect(404);
    expect(sql).toHaveBeenCalledTimes(1);
    const [query, params] = sql.mock.calls[0];
    expect(query).toMatch(scope);
    expect(params).toEqual([viewer, prescriptionId]);
  });

  it('no longer documents 501', () => {
    const { paths } = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const { responses } =
      paths['/api/prescriptions/{prescriptionId}/items'].get!;
    expect(responses).not.toHaveProperty('501');
  });

  describe('POST', () => {
    const body = {
      medication_name: 'Amoxicillin',
      dosage: '250mg',
      frequency: 'twice daily',
      duration_days: 7,
      instructions: 'Give after meals.',
    };

    const post = (
      roles: string[],
      payload: object = body,
      id = prescriptionId,
    ) =>
      request(app.getHttpServer())
        .post(`/api/prescriptions/${id}/items`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    // Answers each statement of the add transaction.
    const mockDatabase = () =>
      sql.mockImplementation(async (query) => {
        if (query.startsWith('SELECT')) {
          return { records: [{ r_id: recordId, p_id: prescriptionId }] };
        }
        if (query.startsWith('INSERT')) {
          return { records: [], raw: [{ id: itemId }] };
        }
        return { records: [] };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s add an item to the prescription in the path',
      async (role) => {
        mockDatabase();
        const res = await post([role]).expect(201);
        expect(res.body).toEqual({
          code: 201,
          message: 'Success',
          data: { id: itemId, prescription_id: prescriptionId, ...body },
        });
        expect(calls('INSERT INTO "prescription_items"')[0][1]).toEqual([
          prescriptionId,
          'Amoxicillin',
          '250mg',
          'twice daily',
          7,
          'Give after meals.',
        ]);
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it('does not depend on existing items, so an empty prescription accepts one', async () => {
      mockDatabase();
      await post(['ADMIN']).expect(201);
      expect(calls('SELECT')).toHaveLength(1);
      expect(calls('SELECT')[0][0]).not.toContain('prescription_items');
    });

    it('returns 404 when the prescription is deleted while waiting for the lock', async () => {
      sql.mockImplementation(async (query) => {
        if (query.startsWith('INSERT')) {
          throw new QueryFailedError(
            'INSERT',
            [],
            Object.assign(new Error('foreign key'), { code: '23503' }),
          );
        }
        return {
          records: query.startsWith('SELECT')
            ? [{ r_id: recordId, p_id: prescriptionId }]
            : [],
        };
      });
      const res = await post(['ADMIN']).expect(404);
      expect(res.body.message).toBe('Prescription not found.');
      expect(calls('ROLLBACK')).toHaveLength(1);
    });

    it('trims text and saves omitted instructions as null', async () => {
      mockDatabase();
      const { instructions: _instructions, ...required } = body;
      const res = await post(['ADMIN'], {
        ...required,
        medication_name: '  Meloxicam ',
      }).expect(201);
      expect(res.body.data).toMatchObject({
        medication_name: 'Meloxicam',
        instructions: null,
      });
    });

    it('accepts a duration of 400 days', async () => {
      mockDatabase();
      const res = await post(['ADMIN'], { ...body, duration_days: 400 });
      expect(res.status).toBe(201);
      expect(res.body.data.duration_days).toBe(400);
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .post(`/api/prescriptions/${prescriptionId}/items`)
        .send(body)
        .expect(401);
      await post(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'Prescription not found.'],
      ['vi', 'Không tìm thấy đơn thuốc.'],
    ])(
      'returns a localized 404 for a missing prescription and saves nothing (%s)',
      async (lang, text) => {
        const res = await post(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(404);
        expect(res.body.message).toBe(text);
        expect(calls('SELECT')[0][1]).toEqual([prescriptionId]);
        expect(calls('INSERT')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('returns 404 for a clinic the CLINIC_ADMIN is not assigned to', async () => {
      await post(['CLINIC_ADMIN']).expect(404);
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(params).toEqual([viewer, prescriptionId]);
      expect(calls('INSERT')).toHaveLength(0);
    });

    it.each([
      [
        'duration_days 0',
        { ...body, duration_days: 0 },
        'Duration must be a whole number of days from 1 to 2147483647.',
      ],
      [
        'duration_days 2147483648',
        { ...body, duration_days: 2147483648 },
        'Duration must be a whole number of days from 1 to 2147483647.',
      ],
      [
        'a blank medication name',
        { ...body, medication_name: ' ' },
        'Enter a medication name.',
      ],
      [
        'an extra field',
        { ...body, prescription_id: prescriptionId },
        'Field prescription_id is not allowed.',
      ],
    ])('rejects %s', async (_case, payload, text) => {
      const res = await post(['ADMIN'], payload).expect(400);
      expect(res.body.message).toContain(text);
      expect(sql).not.toHaveBeenCalled();
    });

    it('rejects an invalid prescription ID', async () => {
      await post(['ADMIN'], body, 'invalid')
        .expect(400)
        .expect(/The prescription ID is invalid\./);
      expect(sql).not.toHaveBeenCalled();
    });

    it('no longer documents 501', () => {
      const { paths } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } =
        paths['/api/prescriptions/{prescriptionId}/items'].post!;
      expect(responses).not.toHaveProperty('501');
    });
  });

  describe('PATCH prescription-items/:id', () => {
    const patch = (
      roles: string[],
      payload: object = { dosage: '500mg' },
      id = itemId,
    ) =>
      request(app.getHttpServer())
        .patch(`/api/prescription-items/${id}`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    const item = {
      id: itemId,
      prescription_id: prescriptionId,
      medication_name: 'Amoxicillin',
      dosage: '250mg',
      frequency: 'twice daily',
      duration_days: 7,
      instructions: 'Give after meals.',
    };

    // Answers the access check, then the read after the update.
    const mockDatabase = (saved: object | null = {}) =>
      sql.mockImplementation(async (query) => {
        if (!query.startsWith('SELECT')) return { records: [] };
        if (query.includes('FOR UPDATE')) {
          return { records: [{ r_id: recordId, p_id: prescriptionId }] };
        }
        if (!saved) return { records: [] };
        return {
          records: [
            Object.fromEntries(
              Object.entries({ ...item, ...saved }).map(([key, value]) => [
                `PrescriptionItemEntity_${key}`,
                value,
              ]),
            ),
          ],
        };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s update every field',
      async (role) => {
        const payload = {
          medication_name: 'Meloxicam',
          dosage: '500mg',
          frequency: 'once daily',
          duration_days: 400,
          instructions: 'Give with food.',
        };
        mockDatabase(payload);
        const res = await patch([role], payload).expect(200);
        expect(res.body).toEqual({
          code: 200,
          message: 'Success',
          data: { id: itemId, prescription_id: prescriptionId, ...payload },
        });
        expect(calls('UPDATE')[0][1]).toEqual([
          ...Object.values(payload),
          itemId,
        ]);
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it.each([
      ['medication_name', { medication_name: ' Meloxicam ' }, 'Meloxicam'],
      ['dosage', { dosage: '500mg' }, '500mg'],
      ['frequency', { frequency: 'once daily' }, 'once daily'],
      ['duration_days', { duration_days: 14 }, 14],
      ['instructions', { instructions: 'Give with food.' }, 'Give with food.'],
      ['instructions with null', { instructions: null }, null],
      ['instructions with blank text', { instructions: '  ' }, null],
    ])('updates only %s', async (_case, payload, value) => {
      const [field] = Object.keys(payload);
      mockDatabase({ [field]: value });
      const res = await patch(['ADMIN'], payload).expect(200);
      expect(res.body.data).toEqual({ ...item, [field]: value });
      const [query, params] = calls('UPDATE')[0];
      expect(query).toContain(
        `UPDATE "prescription_items" SET "${field}" = $1 WHERE`,
      );
      expect(params).toEqual([value, itemId]);
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .patch(`/api/prescription-items/${itemId}`)
        .send({ dosage: '500mg' })
        .expect(401);
      await patch(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'Prescription item not found.'],
      ['vi', 'Không tìm thấy thuốc trong đơn.'],
    ])(
      'returns a localized 404 for an unknown item (%s)',
      async (lang, text) => {
        const res = await patch(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(404);
        expect(res.body.message).toBe(text);
        expect(calls('SELECT')[0][1]).toEqual([itemId]);
        expect(calls('UPDATE')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('returns the same 404 for another clinic and changes nothing', async () => {
      const res = await patch(['CLINIC_ADMIN', 'CUSTOMER']).expect(404);
      expect(res.body.message).toBe('Prescription item not found.');
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).not.toMatch(CUSTOMER_SCOPE);
      expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(params).toEqual([viewer, itemId]);
      expect(calls('UPDATE')).toHaveLength(0);
    });

    it('returns 404 when the item is removed while waiting for the lock', async () => {
      mockDatabase(null);
      await patch(['ADMIN']).expect(404);
      expect(calls('ROLLBACK')).toHaveLength(1);
      expect(calls('COMMIT')).toHaveLength(0);
    });

    it.each([
      ['an empty body', {}, 'Provide at least one medication field to update.'],
      [
        'prescription_id',
        { dosage: '500mg', prescription_id: recordId },
        'Provide at least one medication field to update.',
      ],
      [
        'duration_days 0',
        { duration_days: 0 },
        'Duration must be a whole number of days from 1 to 2147483647.',
      ],
      [
        'duration_days 1.5',
        { duration_days: 1.5 },
        'Duration must be a whole number of days from 1 to 2147483647.',
      ],
      [
        'duration_days 2147483648',
        { duration_days: 2147483648 },
        'Duration must be a whole number of days from 1 to 2147483647.',
      ],
      ['a null dosage', { dosage: null }, 'Enter a dosage.'],
      [
        'a blank medication name',
        { medication_name: ' ' },
        'Enter a medication name.',
      ],
    ])('rejects %s', async (_case, payload, text) => {
      const res = await patch(['ADMIN'], payload).expect(400);
      expect(res.body.message).toContain(text);
      expect(sql).not.toHaveBeenCalled();
    });

    it('rejects an invalid item ID', async () => {
      await patch(['ADMIN'], undefined, 'invalid')
        .expect(400)
        .expect(/The prescription item ID is invalid\./);
      expect(sql).not.toHaveBeenCalled();
    });

    it('no longer documents 501', () => {
      const { paths } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } = paths['/api/prescription-items/{id}'].patch!;
      expect(responses).not.toHaveProperty('501');
    });
  });

  describe('DELETE prescription-items/:id', () => {
    const remove = (roles: string[], id = itemId) =>
      request(app.getHttpServer())
        .delete(`/api/prescription-items/${id}`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    // Keeps the items in memory: finds one by id, then deletes it.
    const mockDatabase = (stored: string[]) =>
      sql.mockImplementation(async (query, params) => {
        const id = (params as string[] | undefined)?.at(-1) ?? '';
        const index = stored.indexOf(id);
        if (query.startsWith('SELECT')) {
          return {
            records:
              index < 0 ? [] : [{ r_id: recordId, p_id: prescriptionId }],
          };
        }
        if (query.startsWith('DELETE')) {
          const removed = index < 0 ? [] : stored.splice(index, 1);
          return { records: [], affected: removed.length };
        }
        return { records: [] };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s remove one item and keeps the others',
      async (role) => {
        const stored = [itemId, recordId];
        mockDatabase(stored);
        const res = await remove([role]).expect(200);
        expect(res.body).toEqual({ code: 200, message: 'Success', data: null });
        expect(stored).toEqual([recordId]);
        expect(calls('DELETE')).toHaveLength(1);
        const [query, params] = calls('DELETE')[0];
        expect(query).toMatch(
          /^DELETE FROM "prescription_items" WHERE "id" (= \$1|IN \(\$1\))$/,
        );
        expect(params).toEqual([itemId]);
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it('keeps the prescription after its last item is removed', async () => {
      const stored = [itemId];
      mockDatabase(stored);
      await remove(['ADMIN']).expect(200);
      expect(stored).toEqual([]);
      expect(calls('DELETE FROM "prescriptions"')).toHaveLength(0);
      expect(calls('UPDATE')).toHaveLength(0);
    });

    it('returns 404 when the same item is deleted again', async () => {
      mockDatabase([itemId]);
      await remove(['ADMIN']).expect(200);
      await remove(['ADMIN']).expect(404);
      expect(calls('DELETE')).toHaveLength(1);
    });

    it('returns 404 when the item is removed while waiting for the lock', async () => {
      sql.mockImplementation(async (query) =>
        query.startsWith('SELECT')
          ? { records: [{ r_id: recordId, p_id: prescriptionId }] }
          : { records: [], affected: 0 },
      );
      await remove(['ADMIN']).expect(404);
      expect(calls('DELETE')).toHaveLength(1);
      expect(calls('ROLLBACK')).toHaveLength(1);
      expect(calls('COMMIT')).toHaveLength(0);
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .delete(`/api/prescription-items/${itemId}`)
        .expect(401);
      await remove(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'Prescription item not found.'],
      ['vi', 'Không tìm thấy thuốc trong đơn.'],
    ])(
      'returns a localized 404 for an unknown item (%s)',
      async (lang, text) => {
        const res = await remove(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(404);
        expect(res.body.message).toBe(text);
        expect(calls('DELETE')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('returns the same 404 for another clinic and removes nothing', async () => {
      const res = await remove(['CLINIC_ADMIN', 'CUSTOMER']).expect(404);
      expect(res.body.message).toBe('Prescription item not found.');
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).not.toMatch(CUSTOMER_SCOPE);
      expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(params).toEqual([viewer, itemId]);
      expect(calls('DELETE')).toHaveLength(0);
    });

    it('rejects an invalid item ID', async () => {
      await remove(['ADMIN'], 'invalid')
        .expect(400)
        .expect(/The prescription item ID is invalid\./);
      expect(sql).not.toHaveBeenCalled();
    });

    it('no longer documents 501', () => {
      const { paths } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } = paths['/api/prescription-items/{id}'].delete!;
      expect(responses).not.toHaveProperty('501');
    });
  });
});
