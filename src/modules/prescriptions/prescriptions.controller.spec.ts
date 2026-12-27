import { fileURLToPath } from 'node:url';
import {
  ForbiddenException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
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
import { PrescriptionsController } from './prescriptions.controller.js';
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

describe('medical-records/:medicalRecordId/prescription', () => {
  const secret = 'prescription-test-only';
  const jwt = new JwtService({ secret });
  const viewer = '11111111-1111-4111-8111-111111111111';
  const recordId = '22222222-2222-4222-8222-222222222222';
  const prescriptionId = '33333333-3333-4333-8333-333333333333';
  const recordRow = {
    r_id: recordId,
    p_id: null as string | null,
    p_medical_record_id: null as string | null,
    p_instructions: null as string | null,
    p_issued_at: null as string | null,
  };
  const prescriptionRow = {
    ...recordRow,
    p_id: prescriptionId,
    p_medical_record_id: recordId,
    p_instructions: 'Give with food.',
    p_issued_at: '2026-12-24',
  };
  const sql =
    vi.fn<
      (
        query: string,
        params?: unknown,
      ) => Promise<{ records: object[]; affected?: number }>
    >();
  let app: INestApplication<App>;
  let db: TestDataSource;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', secret);
    db = new TestDataSource({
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
      controllers: [PrescriptionsController],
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

  const get = (roles: string[], id = recordId) =>
    request(app.getHttpServer())
      .get(`/api/medical-records/${id}/prescription`)
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });

  it('requires authentication and a supported role', async () => {
    await request(app.getHttpServer())
      .get(`/api/medical-records/${recordId}/prescription`)
      .expect(401);
    await get(['OTHER']).expect(403);
    expect(sql).not.toHaveBeenCalled();
  });

  it('rejects an invalid medical record ID', async () => {
    await get(['ADMIN'], 'invalid')
      .expect(400)
      .expect(/The medical record ID is invalid\./);
    expect(sql).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'CLINIC_ADMIN', 'CUSTOMER'])(
    'returns the prescription to %s without items',
    async (role) => {
      sql.mockResolvedValue({ records: [prescriptionRow] });
      const res = await get([role]).expect(200);
      expect(res.body).toEqual({
        code: 200,
        message: 'Success',
        data: {
          id: prescriptionId,
          medical_record_id: recordId,
          instructions: 'Give with food.',
          issued_at: '2026-12-24',
        },
      });
    },
  );

  it('returns null data when the medical record has no prescription', async () => {
    sql.mockResolvedValue({ records: [recordRow] });
    const res = await get(['CUSTOMER']).expect(200);
    expect(res.body).toEqual({ code: 200, message: 'Success', data: null });
  });

  it('does not depend on items, so an empty prescription is still returned', async () => {
    sql.mockResolvedValue({ records: [prescriptionRow] });
    const res = await get(['ADMIN']).expect(200);
    expect(res.body.data.id).toBe(prescriptionId);
    expect(sql).toHaveBeenCalledTimes(1);
    expect(sql.mock.calls[0][0]).not.toContain('prescription_items');
  });

  it('gives ADMIN access to every medical record', async () => {
    await get(['ADMIN']).expect(404);
    const [query, params] = sql.mock.calls[0];
    expect(query).not.toMatch(CLINIC_SCOPE);
    expect(query).not.toMatch(CUSTOMER_SCOPE);
    expect(params).toEqual([recordId]);
  });

  it('hides medical records of clinics a CLINIC_ADMIN is not assigned to', async () => {
    await get(['CLINIC_ADMIN']).expect(404);
    const [query, params] = sql.mock.calls[0];
    expect(query).toMatch(CLINIC_SCOPE);
    expect(query).not.toMatch(CUSTOMER_SCOPE);
    expect(params).toEqual([viewer, recordId]);
  });

  it("hides medical records of another customer's pet or visit", async () => {
    await get(['CUSTOMER']).expect(404);
    const [query, params] = sql.mock.calls[0];
    expect(query).toMatch(CUSTOMER_SCOPE);
    expect(query).not.toMatch(CLINIC_SCOPE);
    expect(params).toEqual([viewer, recordId]);
  });

  it.each([
    ['en', 'Medical record not found.'],
    ['vi', 'Không tìm thấy hồ sơ bệnh án.'],
  ])(
    'returns a localized 404 for a missing record (%s)',
    async (lang, text) => {
      const res = await get(['ADMIN']).set('Accept-Language', lang).expect(404);
      expect(res.body.message).toBe(text);
    },
  );

  it('ignores customer ownership and locks the appointment in write mode', () => {
    const service = app.get(PrescriptionsService);
    const query = service['records'](
      db.manager,
      { sub: viewer, roles: ['CUSTOMER', 'CLINIC_ADMIN'] },
      true,
    ).getQuery();
    expect(query).toContain('clinic_admins');
    expect(query).not.toContain('owner_user_id');
    expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
    expect(() =>
      service['records'](
        db.manager,
        { sub: viewer, roles: ['CUSTOMER'] },
        true,
      ),
    ).toThrow(ForbiddenException);
  });

  it('documents nullable data and no longer documents 501', () => {
    const { paths, components } = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const { responses } =
      paths['/api/medical-records/{medicalRecordId}/prescription'].get!;
    expect(responses).not.toHaveProperty('501');
    expect(components?.schemas?.PrescriptionResponseDto).toMatchObject({
      properties: { data: { nullable: true } },
    });
    expect(components?.schemas?.PrescriptionDto).not.toHaveProperty(
      'properties.items',
    );
  });

  describe('POST', () => {
    const item = {
      medication_name: 'Amoxicillin',
      dosage: '250mg',
      frequency: 'twice daily',
      duration_days: 7,
      instructions: 'Give after meals.',
    };
    const body = {
      instructions: 'Give with food after meals.',
      issued_at: '2026-12-20',
      items: [item],
    };

    const post = (roles: string[], payload: object = body) =>
      request(app.getHttpServer())
        .post(`/api/medical-records/${recordId}/prescription`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    // Answers each statement of the create transaction.
    const mockDatabase = (failure?: { table: string; error: Error }) =>
      sql.mockImplementation(async (query, params) => {
        if (failure && query.startsWith(`INSERT INTO "${failure.table}"`)) {
          throw failure.error;
        }
        if (query.startsWith('SELECT')) return { records: [recordRow] };
        if (query.startsWith('INSERT INTO "prescriptions"')) {
          return { records: [], raw: [{ id: prescriptionId }] };
        }
        if (query.startsWith('INSERT INTO "prescription_items"')) {
          const rows = (params as unknown[]).length / 6;
          return {
            records: [],
            raw: Array.from({ length: rows }, (_, i) => ({ id: `item-${i}` })),
          };
        }
        return { records: [] };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s create a prescription with one item',
      async (role) => {
        mockDatabase();
        const res = await post([role]).expect(201);
        expect(res.body).toEqual({
          code: 201,
          message: 'Success',
          data: {
            id: prescriptionId,
            medical_record_id: recordId,
            instructions: 'Give with food after meals.',
            issued_at: '2026-12-20',
          },
        });
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it('saves every item under the new prescription', async () => {
      mockDatabase();
      await post(['ADMIN'], {
        issued_at: '2026-12-20',
        items: [
          item,
          { ...item, medication_name: '  Meloxicam ', instructions: ' ' },
        ],
      }).expect(201);
      expect(calls('INSERT INTO "prescriptions"')[0][1]).toEqual([
        recordId,
        null,
        '2026-12-20',
      ]);
      const params = calls('INSERT INTO "prescription_items"').flatMap(
        ([, values]) => values as unknown[],
      );
      expect(params).toEqual([
        prescriptionId,
        'Amoxicillin',
        '250mg',
        'twice daily',
        7,
        'Give after meals.',
        prescriptionId,
        'Meloxicam',
        '250mg',
        'twice daily',
        7,
        null,
      ]);
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .post(`/api/medical-records/${recordId}/prescription`)
        .send(body)
        .expect(401);
      await post(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it('returns 404 for a missing record or another clinic and saves nothing', async () => {
      const res = await post(['CLINIC_ADMIN']).expect(404);
      expect(res.body.message).toBe('Medical record not found.');
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(params).toEqual([viewer, recordId]);
      expect(calls('INSERT')).toHaveLength(0);
      expect(calls('ROLLBACK')).toHaveLength(1);
    });

    it.each([
      ['en', 'This medical record already has a prescription.'],
      ['vi', 'Hồ sơ bệnh án này đã có đơn thuốc.'],
    ])('returns a localized 409 for a duplicate (%s)', async (lang, text) => {
      mockDatabase({
        table: 'prescriptions',
        error: new QueryFailedError(
          'INSERT',
          [],
          Object.assign(new Error('duplicate key'), {
            code: '23505',
          }),
        ),
      });
      const res = await post(['ADMIN'])
        .set('Accept-Language', lang)
        .expect(409);
      expect(res.body.message).toBe(text);
      expect(calls('INSERT INTO "prescription_items"')).toHaveLength(0);
      expect(calls('ROLLBACK')).toHaveLength(1);
    });

    it('rolls the prescription back when an item cannot be saved', async () => {
      mockDatabase({
        table: 'prescription_items',
        error: new QueryFailedError('INSERT', [], new Error('item failed')),
      });
      await post(['ADMIN']).expect(500);
      expect(calls('INSERT INTO "prescriptions"')).toHaveLength(1);
      expect(calls('ROLLBACK')).toHaveLength(1);
      expect(calls('COMMIT')).toHaveLength(0);
    });

    it.each([
      [
        'missing items',
        { issued_at: '2026-12-20' },
        'Add at least one medication to the prescription.',
      ],
      [
        'empty items',
        { ...body, items: [] },
        'Add at least one medication to the prescription.',
      ],
      [
        'an invalid item',
        { ...body, items: [item, { ...item, duration_days: 0 }] },
        'items.1.Duration must be a whole number of days from 1 to 2147483647.',
      ],
      [
        'an invalid date',
        { ...body, issued_at: '2026-02-30' },
        'Enter a valid issue date in YYYY-MM-DD format.',
      ],
      [
        'an extra field',
        { ...body, medical_record_id: recordId },
        'Field medical_record_id is not allowed.',
      ],
      [
        'an extra field in an item',
        { ...body, items: [{ ...item, prescription_id: prescriptionId }] },
        'items.0.Field prescription_id is not allowed.',
      ],
    ])('rejects %s', async (_case, payload, text) => {
      const res = await post(['ADMIN'], payload).expect(400);
      expect(res.body.message).toContain(text);
      expect(sql).not.toHaveBeenCalled();
    });

    it('translates item errors to Vietnamese', async () => {
      const res = await post(['ADMIN'], { ...body, items: [] })
        .set('Accept-Language', 'vi')
        .expect(400);
      expect(res.body.message).toEqual([
        'Vui lòng thêm ít nhất một loại thuốc vào đơn.',
      ]);
    });

    it('documents items as required and no longer documents 501', () => {
      const { paths, components } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } =
        paths['/api/medical-records/{medicalRecordId}/prescription'].post!;
      expect(responses).not.toHaveProperty('501');
      expect(components?.schemas?.CreatePrescriptionDto).toMatchObject({
        required: ['issued_at', 'items'],
        properties: { items: { type: 'array', minItems: 1 } },
      });
    });
  });

  describe('PATCH prescriptions/:id', () => {
    const patch = (
      roles: string[],
      payload: object = { instructions: 'Updated note' },
      id = prescriptionId,
    ) =>
      request(app.getHttpServer())
        .patch(`/api/prescriptions/${id}`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' })
        .send(payload);

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    // Answers the access check, then the read after the update.
    const mockDatabase = (saved: object | null = {}) =>
      sql.mockImplementation(async (query) => {
        if (!query.startsWith('SELECT')) return { records: [] };
        if (query.includes('FOR UPDATE')) return { records: [prescriptionRow] };
        if (!saved) return { records: [] };
        const row = {
          id: prescriptionId,
          medical_record_id: recordId,
          instructions: 'Give with food.',
          issued_at: '2026-12-24',
          ...saved,
        };
        return {
          records: [
            Object.fromEntries(
              Object.entries(row).map(([key, value]) => [
                `PrescriptionEntity_${key}`,
                value,
              ]),
            ),
          ],
        };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s update both fields',
      async (role) => {
        const payload = {
          instructions: 'Updated note',
          issued_at: '2026-12-21',
        };
        mockDatabase(payload);
        const res = await patch([role], payload).expect(200);
        expect(res.body).toEqual({
          code: 200,
          message: 'Success',
          data: {
            id: prescriptionId,
            medical_record_id: recordId,
            ...payload,
          },
        });
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it.each([
      ['instructions', { instructions: '  Updated note ' }, 'Updated note'],
      ['issued_at', { issued_at: '2026-12-21' }, '2026-12-21'],
      ['instructions with null', { instructions: null }, null],
      ['instructions with blank text', { instructions: '  ' }, null],
    ])('updates only %s', async (_case, payload, value) => {
      const [field] = Object.keys(payload);
      mockDatabase({ [field]: value });
      const res = await patch(['ADMIN'], payload).expect(200);
      expect(res.body.data).toEqual({
        id: prescriptionId,
        medical_record_id: recordId,
        instructions: 'Give with food.',
        issued_at: '2026-12-24',
        [field]: value,
      });
      const [query, params] = calls('UPDATE')[0];
      expect(query).toContain(
        `UPDATE "prescriptions" SET "${field}" = $1 WHERE`,
      );
      expect(params).toEqual([value, prescriptionId]);
    });

    it('does not read or change items, so an empty prescription can be updated', async () => {
      mockDatabase();
      await patch(['ADMIN']).expect(200);
      expect(calls('UPDATE')).toHaveLength(1);
      for (const [query] of sql.mock.calls) {
        expect(query).not.toContain('prescription_items');
      }
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .patch(`/api/prescriptions/${prescriptionId}`)
        .send({ instructions: 'Updated note' })
        .expect(401);
      await patch(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'Prescription not found.'],
      ['vi', 'Không tìm thấy đơn thuốc.'],
    ])(
      'returns a localized 404 for a missing prescription (%s)',
      async (lang, text) => {
        const res = await patch(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(404);
        expect(res.body.message).toBe(text);
        expect(calls('UPDATE')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('returns 404 for another clinic and changes nothing', async () => {
      await patch(['CLINIC_ADMIN', 'CUSTOMER']).expect(404);
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).not.toMatch(CUSTOMER_SCOPE);
      expect(query).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(params).toEqual([viewer, prescriptionId]);
      expect(calls('UPDATE')).toHaveLength(0);
    });

    it('returns 404 when the prescription is deleted while waiting for the lock', async () => {
      mockDatabase(null);
      await patch(['ADMIN']).expect(404);
      expect(calls('ROLLBACK')).toHaveLength(1);
      expect(calls('COMMIT')).toHaveLength(0);
    });

    it.each([
      [
        'an empty body',
        {},
        'Provide at least one of instructions or issued_at.',
      ],
      [
        'medical_record_id',
        { instructions: 'Updated note', medical_record_id: recordId },
        'Provide at least one of instructions or issued_at.',
      ],
      [
        'an invalid date',
        { issued_at: '2026-02-30' },
        'Enter a valid issue date in YYYY-MM-DD format.',
      ],
      [
        'a null date',
        { issued_at: null },
        'Enter a valid issue date in YYYY-MM-DD format.',
      ],
    ])('rejects %s', async (_case, payload, text) => {
      const res = await patch(['ADMIN'], payload).expect(400);
      expect(res.body.message).toContain(text);
      expect(sql).not.toHaveBeenCalled();
    });

    it('rejects an invalid prescription ID', async () => {
      await patch(['ADMIN'], undefined, 'invalid')
        .expect(400)
        .expect(/The prescription ID is invalid\./);
      expect(sql).not.toHaveBeenCalled();
    });

    it('no longer documents 501', () => {
      const { paths } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } = paths['/api/prescriptions/{id}'].patch!;
      expect(responses).not.toHaveProperty('501');
    });
  });

  describe('DELETE prescriptions/:id', () => {
    const send = (method: 'delete' | 'get' | 'post', path: string) =>
      request(app.getHttpServer())
        [method](`/api/${path}`)
        .auth(jwt.sign({ sub: viewer, roles: ['ADMIN'], jti: 'test' }), {
          type: 'bearer',
        });

    const remove = (roles: string[], id = prescriptionId) =>
      request(app.getHttpServer())
        .delete(`/api/prescriptions/${id}`)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });

    const calls = (text: string) =>
      sql.mock.calls.filter(([query]) => query.startsWith(text));

    // Keeps one medical record in memory, with its prescription and item count.
    const mockDatabase = (stored: { prescription: boolean; items: number }) =>
      sql.mockImplementation(async (query) => {
        if (query.startsWith('DELETE FROM "prescriptions"')) {
          const affected = stored.prescription ? 1 : 0;
          stored.prescription = false;
          return { records: [], affected };
        }
        if (query.startsWith('INSERT INTO "prescriptions"')) {
          stored.prescription = true;
          return { records: [], raw: [{ id: prescriptionId }] };
        }
        if (query.startsWith('INSERT INTO "prescription_items"')) {
          stored.items += 1;
          return { records: [], raw: [{ id: 'item-0' }] };
        }
        if (!query.startsWith('SELECT')) return { records: [] };
        if (query.includes('"prescription_items"')) {
          return { records: stored.items ? [{ row_exists: 1 }] : [] };
        }
        if (stored.prescription) return { records: [prescriptionRow] };
        return { records: query.includes('"p"."id" = $') ? [] : [recordRow] };
      });

    it.each(['ADMIN', 'CLINIC_ADMIN'])(
      'lets %s delete a prescription with no items',
      async (role) => {
        const stored = { prescription: true, items: 0 };
        mockDatabase(stored);
        const res = await remove([role]).expect(200);
        expect(res.body).toEqual({ code: 200, message: 'Success', data: null });
        expect(stored.prescription).toBe(false);
        expect(calls('DELETE')).toHaveLength(1);
        expect(calls('DELETE')[0][1]).toEqual([prescriptionId]);
        expect(calls('COMMIT')).toHaveLength(1);
      },
    );

    it.each([
      [
        'en',
        'Remove all medications from this prescription before deleting it.',
      ],
      ['vi', 'Vui lòng xóa hết thuốc trong đơn trước khi xóa đơn thuốc.'],
    ])(
      'returns a localized 409 and deletes nothing while one item is left (%s)',
      async (lang, text) => {
        const stored = { prescription: true, items: 1 };
        mockDatabase(stored);
        const res = await remove(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(409);
        expect(res.body.message).toBe(text);
        expect(stored).toEqual({ prescription: true, items: 1 });
        expect(calls('DELETE')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('checks for items only after taking the lock', async () => {
      mockDatabase({ prescription: true, items: 0 });
      await remove(['ADMIN']).expect(200);
      const [access, items] = calls('SELECT');
      expect(access[0]).toMatch(/FOR UPDATE OF "?a"?$/);
      expect(items[0]).toContain('"prescription_items"');
      expect(items[1]).toEqual([prescriptionId]);
    });

    it('keeps the medical record, which can get a new prescription', async () => {
      mockDatabase({ prescription: true, items: 0 });
      const path = `medical-records/${recordId}/prescription`;
      await remove(['ADMIN']).expect(200);
      expect((await send('get', path).expect(200)).body.data).toBeNull();
      await send('post', path)
        .send({
          issued_at: '2026-12-20',
          items: [
            {
              medication_name: 'Amoxicillin',
              dosage: '250mg',
              frequency: 'twice daily',
              duration_days: 7,
            },
          ],
        })
        .expect(201);
    });

    it('requires authentication and rejects CUSTOMER', async () => {
      await request(app.getHttpServer())
        .delete(`/api/prescriptions/${prescriptionId}`)
        .expect(401);
      await remove(['CUSTOMER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'Prescription not found.'],
      ['vi', 'Không tìm thấy đơn thuốc.'],
    ])(
      'returns a localized 404 for a missing prescription (%s)',
      async (lang, text) => {
        const res = await remove(['ADMIN'])
          .set('Accept-Language', lang)
          .expect(404);
        expect(res.body.message).toBe(text);
        expect(calls('DELETE')).toHaveLength(0);
        expect(calls('ROLLBACK')).toHaveLength(1);
      },
    );

    it('returns 404 for another clinic and deletes nothing', async () => {
      await remove(['CLINIC_ADMIN', 'CUSTOMER']).expect(404);
      const [query, params] = calls('SELECT')[0];
      expect(query).toMatch(CLINIC_SCOPE);
      expect(query).not.toMatch(CUSTOMER_SCOPE);
      expect(params).toEqual([viewer, prescriptionId]);
      expect(calls('DELETE')).toHaveLength(0);
    });

    it('returns 404 when the prescription is deleted while waiting for the lock', async () => {
      sql.mockImplementation(async (query) => ({
        records: query.includes('FOR UPDATE') ? [prescriptionRow] : [],
        affected: 0,
      }));
      await remove(['ADMIN']).expect(404);
      expect(calls('ROLLBACK')).toHaveLength(1);
      expect(calls('COMMIT')).toHaveLength(0);
    });

    it('rejects an invalid prescription ID', async () => {
      await remove(['ADMIN'], 'invalid')
        .expect(400)
        .expect(/The prescription ID is invalid\./);
      expect(sql).not.toHaveBeenCalled();
    });

    it('documents 409 and no longer documents 501', () => {
      const { paths } = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const { responses } = paths['/api/prescriptions/{id}'].delete!;
      expect(responses).toHaveProperty('409');
      expect(responses).not.toHaveProperty('501');
    });
  });
});
