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
import { DataSource, getMetadataArgsStorage, QueryFailedError } from 'typeorm';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { VaccinationsService } from './vaccinations.service.js';
import {
  PetVaccinationsController,
  VaccinationsController,
} from './vaccinations.controller.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';

// Compile the real PostgreSQL joins and predicates without connecting to a database.
class TestDataSource extends DataSource {
  prepare() {
    return this.buildMetadatas();
  }
}

describe('Vaccinations API', () => {
  const secret = 'vaccination-test-only';
  const jwt = new JwtService({ secret });
  const viewer = '11111111-1111-4111-8111-111111111111';
  const id = '22222222-2222-4222-8222-222222222222';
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
      controllers: [VaccinationsController, PetVaccinationsController],
      providers: [
        VaccinationsService,
        {
          provide: getRepositoryToken(PetEntity),
          useValue: db.getRepository(PetEntity),
        },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
        {
          provide: getRepositoryToken(VaccinationRecordEntity),
          useValue: db.getRepository(VaccinationRecordEntity),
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
  describe('POST /api/pets/:petId/vaccinations', () => {
    const url = '/api/pets/' + id + '/vaccinations';
    const create = (...roles: string[]) =>
      request(app.getHttpServer())
        .post(url)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });
    const body = { vaccine_name: 'Rabies', administered_at: '2025-10-15' };
    const linked = {
      ...body,
      medical_record_id: '33333333-3333-4333-8333-333333333333',
    };
    const clinic = {
      pet_id: id,
      clinic_id: '44444444-4444-4444-8444-444444444444',
      clinic_name: 'Sunrise',
      is_active: true,
      date_of_birth: null,
    };
    const pet = {
      records: [{ PetEntity_id: id, PetEntity_date_of_birth: '2020-01-01' }],
    };
    const generated = {
      id: '55555555-5555-4555-8555-555555555555',
      created_at: new Date(),
      updated_at: new Date(),
    };
    const insert = { records: [generated], raw: [generated] };

    it('checks authentication, scope and path before lookup', async () => {
      await request(app.getHttpServer()).post(url).send(body).expect(401);
      await request(app.getHttpServer())
        .post('/api/pets/bad/vaccinations')
        .auth(jwt.sign({ sub: viewer, roles: ['ADMIN'], jti: 'test' }), {
          type: 'bearer',
        })
        .send(body)
        .expect(400);
      await create('OTHER').send(body).expect(403);
      await create('ADMIN', 'CUSTOMER').send(body).expect(400);
      await create('CUSTOMER').query({ scope: 'all' }).send(body).expect(403);
      await create('ADMIN').query({ page: 1 }).send(body).expect(400);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      { vaccine_name: '   ' },
      { vaccine_name: 'x'.repeat(256) },
      { administered_at: '2025-02-29' },
      { next_due_at: '2025-11-15T00:00:00Z' },
      { medical_record_id: 'bad' },
      { notes: 'x'.repeat(2001) },
      { batch_number: 'x'.repeat(101) },
      { administering_clinic_name: 'x'.repeat(256) },
      { source: 'ADMIN_RECORDED' },
      { pet_id: id },
      { created_by_user_id: viewer },
      { recorded_by_clinic_id: id },
      { created_at: '2020-01-01' },
    ])('rejects invalid or unexpected fields (case %#)', async (invalid) => {
      await create('ADMIN')
        .send({ ...body, ...invalid })
        .expect(400);
      expect(sql).not.toHaveBeenCalled();
    });

    it('requires the vaccine and date, and enforces who can specify the clinic or medical record', async () => {
      await create('ADMIN').send({}).expect(400);
      await create('CUSTOMER').send(linked).expect(400);
      await create('CLINIC_ADMIN')
        .send(body)
        .set('Accept-Language', 'vi')
        .expect(400)
        .expect(/chọn bệnh án/);
      for (const role of ['ADMIN', 'CLINIC_ADMIN'])
        await create(role)
          .send({ ...linked, administering_clinic_name: 'Override' })
          .expect(400);
      expect(sql).not.toHaveBeenCalled();
    });

    it('uses the selected customer scope, trims input and returns only the write fields', async () => {
      sql.mockResolvedValueOnce(pet).mockResolvedValueOnce(insert);
      const response = await create('ADMIN', 'CUSTOMER')
        .query({ scope: 'mine' })
        .send({
          ...body,
          vaccine_name: ' Rabies ',
          notes: '  ',
          administering_clinic_name: ' Happy Pet ',
          next_due_at: '2025-12-01',
        })
        .expect(201);
      expect(response.body).toEqual({
        code: 201,
        message: 'Success',
        data: {
          ...body,
          id: generated.id,
          pet_id: id,
          medical_record_id: null,
          recorded_by_clinic_id: null,
          administering_clinic_name: 'Happy Pet',
          source: 'SELF_REPORTED',
          next_due_at: '2025-12-01',
          notes: null,
          batch_number: null,
          created_at: generated.created_at.toISOString(),
          updated_at: generated.updated_at.toISOString(),
        },
      });
      expect(sql.mock.calls[0][0]).toContain('owner_user_id');
      expect(sql.mock.calls[1][1]).toContain(viewer);
      expect(sql).toHaveBeenCalledTimes(2);
    });

    it.each(['CLINIC_ADMIN', 'ADMIN'])(
      'derives the clinic name from the medical record for %s',
      async (role) => {
        sql
          .mockResolvedValueOnce({ records: [clinic] })
          .mockResolvedValueOnce(insert);
        const response = await create(role).send(linked).expect(201);
        expect(response.body.data).toMatchObject({
          ...linked,
          pet_id: id,
          administering_clinic_name: clinic.clinic_name,
          source: role === 'ADMIN' ? 'ADMIN_RECORDED' : 'CLINIC_RECORDED',
          recorded_by_clinic_id: role === 'ADMIN' ? null : clinic.clinic_id,
        });
        const [query, params] = sql.mock.calls[0];
        expect(query).toContain('"pet"."deleted_at" IS NULL');
        if (role === 'CLINIC_ADMIN') {
          expect(query).toContain('clinic_admins');
          expect(params).toContain(viewer);
        }
      },
    );

    it('allows an admin to record an external vaccination', async () => {
      sql.mockResolvedValueOnce(pet).mockResolvedValueOnce(insert);
      const res = await create('ADMIN')
        .send({ ...body, administering_clinic_name: 'Happy Pet' })
        .expect(201);
      expect(res.body.data).toMatchObject({
        source: 'ADMIN_RECORDED',
        medical_record_id: null,
        recorded_by_clinic_id: null,
        administering_clinic_name: 'Happy Pet',
      });
    });

    it('rejects missing or inaccessible pets and records, mismatched pets and inactive clinics', async () => {
      await create('CUSTOMER').send(body).expect(404);
      await create('CLINIC_ADMIN').send(linked).expect(404);
      sql.mockResolvedValueOnce({ records: [{ ...clinic, pet_id: viewer }] });
      await create('ADMIN').send(linked).expect(400);
      sql.mockResolvedValueOnce({ records: [{ ...clinic, is_active: false }] });
      await create('CLINIC_ADMIN').send(linked).expect(403);
      expect(sql).toHaveBeenCalledTimes(4);
    });

    it.each([
      { administered_at: '2019-01-01' },
      { administered_at: '2999-01-01' },
      { next_due_at: body.administered_at },
      { next_due_at: '2025-01-01' },
    ])('rejects inconsistent dates %#', async (invalid) => {
      sql.mockResolvedValueOnce(pet);
      await create('CUSTOMER')
        .send({ ...body, ...invalid })
        .expect(400);
      expect(sql).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['vi', /đã có bản ghi/],
      ['en', /already has a record/],
    ] as const)('localizes duplicate conflicts (%s)', async (lang, message) => {
      const driver = Object.assign(new Error('duplicate'), {
        code: '23505',
        constraint: 'uq_vaccination_active_pet_vaccine_date',
      });
      sql
        .mockResolvedValueOnce(pet)
        .mockRejectedValueOnce(new QueryFailedError('INSERT', [], driver));
      await create('ADMIN')
        .set('Accept-Language', lang)
        .send(body)
        .expect(409)
        .expect(message);
    });
  });

  const get = (...roles: string[]) =>
    request(app.getHttpServer())
      .get('/api/vaccinations')
      .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), { type: 'bearer' });
  it('requires authentication and a supported role', async () => {
    await request(app.getHttpServer()).get('/api/vaccinations').expect(401);
    await get('OTHER').expect(403);
  });
  it('requires an explicit scope for multiple roles and refuses escalation', async () => {
    await get('CUSTOMER', 'ADMIN')
      .set('Accept-Language', 'vi')
      .expect(400)
      .expect(/nhiều vai trò/);
    await get('CUSTOMER').query({ scope: 'all' }).expect(403);
    await get('ADMIN').query({ scope: 'clinic' }).expect(403);
    expect(sql).not.toHaveBeenCalled();
  });
  it.each([
    'scope=bad',
    'page=0',
    'limit=101',
    'sort_by=id',
    'sort_order=bad',
    'source=bad',
    'pet_id=bad',
    'clinic_id=bad',
    'from_date=2026-02-30',
    'from_date=2026-01-02&to_date=2026-01-01',
    'owner_user_id=x',
  ])('rejects %s', async (query) => {
    await get('ADMIN').query(query).expect(400);
    expect(sql).not.toHaveBeenCalled();
  });
  it('limits both items and count to owned active pets and escapes search wildcards', async () => {
    const res = await get('ADMIN', 'CUSTOMER')
      .query({
        scope: 'mine',
        search: '  A%_ ',
        pet_id: id,
        source: 'SELF_REPORTED',
        from_date: '2026-01-01',
        to_date: '2026-12-31',
        page: 2,
        limit: 5,
      })
      .expect(200);
    expect(res.body).toMatchObject({
      code: 200,
      data: {
        items: [],
        meta: { total: 0, page: 2, limit: 5, total_pages: 0 },
      },
    });
    expect(sql).toHaveBeenCalledTimes(2);
    for (const [query, params] of sql.mock.calls) {
      expect(query).toContain('"pet"."owner_user_id" =');
      expect(query).toContain('"pet"."deleted_at" IS NULL');
      expect(query).toContain('"v"."deleted_at" IS NULL');
      expect(params).toEqual(
        expect.arrayContaining([
          viewer,
          id,
          'SELF_REPORTED',
          '2026-01-01',
          '2026-12-31',
          '%A\\%\\_%',
        ]),
      );
    }
    expect(sql.mock.calls.some(([q]) => q.includes('LIMIT 5 OFFSET 5'))).toBe(
      true,
    );
  });
  it('restricts a clinic filter to assigned clinics even with the customer role', async () => {
    await get('CUSTOMER', 'CLINIC_ADMIN')
      .query({ scope: 'clinic', clinic_id: id })
      .expect(200);
    expect(sql).toHaveBeenCalledTimes(2);
    for (const [query, params] of sql.mock.calls) {
      expect(query).toContain('"v"."recorded_by_clinic_id" IN (SELECT');
      expect(query).toContain('"clinic_admins"');
      expect(query).not.toContain('owner_user_id');
      expect(params).toEqual([viewer, id]);
    }
  });
  it('infers admin scope and returns only public list fields for an external vaccination', async () => {
    sql.mockImplementation(async (query) => ({
      records: query.includes('COUNT(')
        ? [{ cnt: '1' }]
        : [
            {
              v_id: id,
              v_vaccine_name: 'Rabies',
              v_source: 'SELF_REPORTED',
              v_administered_at: '2026-03-01',
              v_next_due_at: null,
              v_administering_clinic_name: 'External',
              pet_id: viewer,
              pet_name: 'Mit',
              pet_species: 'Cat',
              pet_avatar_url: null,
              clinic_id: null,
              clinic_name: null,
            },
          ],
    }));
    const res = await get('ADMIN').expect(200);
    expect(res.text).not.toMatch(/can_edit|can_delete|created_by_user_id/);
    expect(res.body).toMatchObject({
      data: {
        meta: { total: 1, total_pages: 1 },
        items: [
          {
            id,
            vaccine_name: 'Rabies',
            pet: { name: 'Mit' },
            recorded_by_clinic: null,
          },
        ],
      },
    });
    for (const [query] of sql.mock.calls) {
      expect(query).toContain('"v"."deleted_at" IS NULL');
      expect(query).not.toMatch(
        /owner_user_id|created_by_user_id|clinic_admins/,
      );
    }
  });

  describe('DELETE /api/vaccinations/:id', () => {
    const remove = (roles: string[], recordId = id) =>
      request(app.getHttpServer())
        .delete('/api/vaccinations/' + recordId)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });

    it('rejects invalid requests before accessing any records', async () => {
      await request(app.getHttpServer())
        .delete('/api/vaccinations/' + id)
        .expect(401);
      await remove(['OTHER']).expect(403);
      await remove(['ADMIN'], 'invalid').expect(400);
      await remove(['ADMIN']).query({ scope: 'bad' }).expect(400);
      await remove(['ADMIN']).query({ pet_id: id }).expect(400);
      await remove(['CUSTOMER', 'ADMIN']).expect(400);
      await remove(['CUSTOMER']).query({ scope: 'all' }).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      { roles: ['ADMIN'], scope: 'all' },
      { roles: ['CLINIC_ADMIN'], scope: 'clinic' },
      { roles: ['CUSTOMER', 'ADMIN'], scope: 'mine' },
    ])(
      'enforces $scope in one soft delete and returns an empty 204',
      async ({ roles, scope }) => {
        sql.mockResolvedValueOnce({ records: [], affected: 1 });
        await remove(roles)
          .query(roles.length > 1 ? { scope } : {})
          .expect(204, '');
        expect(sql).toHaveBeenCalledTimes(1);
        const [query, params] = sql.mock.calls[0];
        expect(query).toContain(
          'UPDATE "vaccination_records" SET "deleted_at" = CURRENT_TIMESTAMP',
        );
        expect(query).toContain('"v"."id" =');
        expect(query).toContain('"deleted_at" IS NULL');
        expect(params).toContain(id);
        if (scope === 'mine') {
          expect(query).toContain('"pet"."owner_user_id" =');
          expect(query).toContain('"pet"."deleted_at" IS NULL');
          expect(query).toContain('"created_by_user_id" =');
          expect(params).toEqual(
            expect.arrayContaining([viewer, 'SELF_REPORTED']),
          );
        } else if (scope === 'clinic') {
          expect(query).toContain('"v"."recorded_by_clinic_id" IN (SELECT');
          expect(query).toContain('clinic_admins');
          expect(params).toEqual(
            expect.arrayContaining([viewer, 'CLINIC_RECORDED']),
          );
        } else {
          expect(query).not.toMatch(/owner_user_id|clinic_admins|"source" =/);
        }
      },
    );

    it.each([
      ['vi', /Bạn không có quyền xóa bản ghi tiêm chủng này/],
      ['en', /You do not have permission to delete this vaccination record/],
    ] as const)(
      'returns a localized 403 for a visible read-only record (%s)',
      async (lang, message) => {
        sql
          .mockResolvedValueOnce({ records: [], affected: 0 })
          .mockResolvedValueOnce({ records: [{ v_id: id }] });
        await remove(['CUSTOMER'])
          .set('Accept-Language', lang)
          .expect(403)
          .expect(message);
        expect(sql.mock.calls[1][0]).toContain('"pet"."owner_user_id" =');
      },
    );

    it.each(['ADMIN', 'CUSTOMER', 'CLINIC_ADMIN'])(
      'hides missing, deleted or out-of-scope records from %s',
      async (role) => {
        sql.mockResolvedValueOnce({ records: [], affected: 0 });
        await remove([role]).expect(404);
        expect(sql).toHaveBeenCalledTimes(2);
        const [query, params] = sql.mock.calls[1];
        expect(query).toContain('"v"."deleted_at" IS NULL');
        expect(params).toContain(id);
        if (role === 'CLINIC_ADMIN') expect(query).toContain('clinic_admins');
        if (role === 'CUSTOMER')
          expect(query).toContain('"pet"."owner_user_id" =');
      },
    );
  });

  describe('GET /api/pets/:petId/vaccinations', () => {
    const path = '/api/pets/' + id + '/vaccinations';
    const history = (roles: string[], url = path) =>
      request(app.getHttpServer())
        .get(url)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });

    it('validates authentication, pet ID, scope and query before lookup', async () => {
      await request(app.getHttpServer()).get(path).expect(401);
      await history(['CUSTOMER'], '/api/pets/bad/vaccinations')
        .expect(400)
        .expect(/pet ID is invalid/);
      await history(['CUSTOMER', 'ADMIN']).expect(400);
      await history(['CUSTOMER']).query({ scope: 'all' }).expect(403);
      for (const query of [
        { pet_id: viewer },
        { page: 0 },
        { limit: 101 },
        { sort_by: 'created_at' },
        { scope: 'bad' },
      ]) {
        await history(['ADMIN']).query(query).expect(400);
      }
      expect(sql).not.toHaveBeenCalled();
    });
    it.each(['ADMIN', 'CUSTOMER', 'CLINIC_ADMIN'])(
      'returns 404 for a missing or inaccessible pet as %s',
      async (role) => {
        await history([role])
          .expect(404)
          .expect(/Pet not found/);
        expect(sql).toHaveBeenCalledTimes(1);
      },
    );
    const petRow = {
      p_id: id,
      p_name: 'Milo',
      p_species: 'Dog',
      p_avatar_url: null,
    };
    const profile = { id, name: 'Milo', species: 'Dog', avatar_url: null };
    it('returns the pet once and omits it from every vaccination', async () => {
      sql
        .mockResolvedValueOnce({ records: [petRow] })
        .mockImplementation(async (q) => ({
          records: q.includes('COUNT(')
            ? [{ cnt: '2' }]
            : [id, viewer].map((key) => ({
                v_id: key,
                v_vaccine_name: 'Rabies',
                v_source: 'SELF_REPORTED',
                v_administered_at: '2026-01-01',
                v_next_due_at: null,
                v_administering_clinic_name: null,
                clinic_id: null,
                clinic_name: null,
              })),
        }));
      const result = await history(['ADMIN']).expect(200);
      expect(result.body).toEqual({
        code: 200,
        message: 'Success',
        data: {
          pet: profile,
          items: [id, viewer].map((key) => ({
            id: key,
            vaccine_name: 'Rabies',
            source: 'SELF_REPORTED',
            administered_at: '2026-01-01',
            next_due_at: null,
            administering_clinic_name: null,
            recorded_by_clinic: null,
          })),
          meta: { page: 1, limit: 10, total: 2, total_pages: 1 },
        },
      });
      expect(sql).toHaveBeenCalledTimes(3);
      for (const [q] of sql.mock.calls.slice(1)) {
        expect(q.split(' FROM ')[0]).not.toContain('"pet".');
      }
    });
    it('limits both the count and records to the requested owned pet', async () => {
      sql.mockResolvedValueOnce({ records: [petRow] });
      const result = await history(['ADMIN', 'CUSTOMER'])
        .query({ scope: 'mine', page: 2, limit: 5 })
        .expect(200);
      expect(result.body).toMatchObject({
        data: {
          pet: profile,
          items: [],
          meta: { page: 2, limit: 5, total: 0, total_pages: 0 },
        },
      });
      expect(sql).toHaveBeenCalledTimes(3);
      expect(sql.mock.calls[0][0]).toContain('"p"."owner_user_id"');
      expect(sql.mock.calls[0][0]).toContain('"p"."deleted_at" IS NULL');
      for (const [q, args] of sql.mock.calls.slice(1)) {
        expect(q).toContain('"v"."pet_id" =');
        expect(q).toContain('"v"."deleted_at" IS NULL');
        expect(args).toEqual(expect.arrayContaining([viewer, id]));
      }
      expect(
        sql.mock.calls.some(
          ([q]) =>
            q.includes('ORDER BY "v_administered_at" DESC') &&
            q.includes('LIMIT 5 OFFSET 5'),
        ),
      ).toBe(true);
    });
    it('allows empty clinic history without widening record visibility', async () => {
      sql.mockResolvedValueOnce({ records: [petRow] });
      const result = await history(['CLINIC_ADMIN']).expect(200);
      expect(result.body).toMatchObject({
        data: {
          pet: profile,
          items: [],
          meta: { total: 0, page: 1, limit: 10 },
        },
      });
      const [lookup, args] = sql.mock.calls[0];
      expect(lookup).toContain('appointments');
      expect(lookup).toContain('vaccination_records');
      expect(args).toEqual(
        expect.arrayContaining([viewer, id, 'CONFIRMED', 'COMPLETED']),
      );
      for (const [q] of sql.mock.calls.slice(1)) {
        expect(q).toContain('clinic_admins');
        expect(q).not.toContain('appointments');
      }
    });
  });

  describe('PATCH /api/vaccinations/:id', () => {
    const patch = (...roles: string[]) =>
      request(app.getHttpServer())
        .patch('/api/vaccinations/' + id)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });
    const current = {
      v_id: id,
      v_source: 'SELF_REPORTED',
      v_created_by_user_id: viewer,
      v_administered_at: '2025-03-01',
      v_next_due_at: '2026-03-01',
      pet_id: id,
      pet_date_of_birth: '2022-01-01',
      version: '2026-03-02 01:00:00.123456+00',
    };
    const clinicRecord = {
      ...current,
      v_source: 'CLINIC_RECORDED',
      clinic_id: id,
      clinic_is_active: true,
      v_recorded_by_clinic_id: id,
      v_created_by_user_id: id,
    };
    const ok = { affected: 1, records: [{ id, pet_id: id, notes: 'ok' }] };

    it('checks the token, path, scope and query before reading the record', async () => {
      await request(app.getHttpServer())
        .patch('/api/vaccinations/' + id)
        .send({ notes: 'ok' })
        .expect(401);
      await request(app.getHttpServer())
        .patch('/api/vaccinations/invalid')
        .auth(jwt.sign({ sub: viewer, roles: ['ADMIN'], jti: 'test' }), {
          type: 'bearer',
        })
        .send({ notes: 'ok' })
        .expect(400);
      await patch('ADMIN', 'CUSTOMER').send({ notes: 'ok' }).expect(400);
      await patch('CUSTOMER')
        .query({ scope: 'all' })
        .send({ notes: 'ok' })
        .expect(403);
      await patch('ADMIN').query({ page: 1 }).send({ notes: 'ok' }).expect(400);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each([
      {},
      { vaccine_name: null },
      { vaccine_name: '   ' },
      { administered_at: null },
      { administered_at: '2026-02-30' },
      { next_due_at: 'invalid' },
      { notes: 'x'.repeat(2001) },
      { batch_number: 'x'.repeat(101) },
      { administering_clinic_name: 'x'.repeat(256) },
      ...[
        'id',
        'pet_id',
        'recorded_by_clinic_id',
        'medical_record_id',
        'created_by_user_id',
        'source',
        'created_at',
        'updated_at',
        'deleted_at',
        'unknown',
      ].map((field) => ({ notes: 'ok', [field]: id })),
    ])('rejects an empty, invalid or protected payload %#', async (body) => {
      await patch('ADMIN').send(body).expect(400);
      expect(sql).not.toHaveBeenCalled();
    });

    it('updates only supplied fields with the exact timestamp and selected owner scope', async () => {
      sql
        .mockResolvedValueOnce({ records: [current] })
        .mockResolvedValueOnce(ok);
      const res = await patch('ADMIN', 'CUSTOMER')
        .query({ scope: 'mine' })
        .send({ notes: ' ok ' })
        .expect(200);
      expect(res.body).toEqual({
        code: 200,
        message: 'Success',
        data: ok.records[0],
      });
      const [query, values] = sql.mock.calls[1];
      expect(query.split(' WHERE ')[0]).not.toMatch(
        /administered_at|next_due_at|vaccine_name|pet_id/,
      );
      expect(query).toContain('owner_user_id');
      expect(query).toContain('created_by_user_id');
      expect(query).toContain('"deleted_at" IS NULL');
      expect(query).toContain('"updated_at" = $');
      expect(values).toEqual(
        expect.arrayContaining([
          'ok',
          current.version,
          viewer,
          'SELF_REPORTED',
        ]),
      );
    });

    it.each([
      { body: { administered_at: '2025-03-01' }, due: undefined },
      { body: { administered_at: '2025-04-01' }, due: null },
      {
        body: { administered_at: '2026-04-01', next_due_at: '2026-08-01' },
        due: '2026-08-01',
      },
      { body: { next_due_at: null }, due: null },
    ])('applies the reminder rule for $body', async ({ body, due }) => {
      sql
        .mockResolvedValueOnce({ records: [current] })
        .mockResolvedValueOnce(ok);
      await patch('CUSTOMER').send(body).expect(200);
      const [query, values] = sql.mock.calls[1];
      expect(query.split(' WHERE ')[0].includes('"next_due_at"')).toBe(
        due !== undefined,
      );
      if (due !== undefined) expect(values).toContain(due);
    });

    it.each([
      { administered_at: '2021-12-31' },
      { administered_at: '2999-01-01' },
      { next_due_at: '2025-03-01' },
      { administered_at: '2025-04-01', next_due_at: '2025-03-30' },
    ])('checks the resulting dates %#', async (body) => {
      sql.mockResolvedValueOnce({ records: [current] });
      await patch('CUSTOMER').send(body).expect(400);
      expect(sql).toHaveBeenCalledTimes(1);
    });

    it('clears nullable fields on an unlinked vaccination', async () => {
      sql
        .mockResolvedValueOnce({ records: [current] })
        .mockResolvedValueOnce(ok);
      await patch('CUSTOMER')
        .send({
          notes: '  ',
          batch_number: null,
          administering_clinic_name: null,
        })
        .expect(200);
      expect(
        (sql.mock.calls[1][1] as unknown[]).filter((value) => value === null),
      ).toHaveLength(3);
    });

    it.each([
      clinicRecord,
      { ...current, v_source: 'ADMIN_RECORDED', v_medical_record_id: id },
      { ...current, v_source: 'CLINIC_RECORDED' },
    ])('locks the clinic name even for ADMIN %#', async (row) => {
      sql.mockResolvedValueOnce({ records: [row] });
      await patch('ADMIN')
        .send({ administering_clinic_name: null })
        .expect(400);
    });

    it('limits clinic updates to active assignments and allows ADMIN to correct history', async () => {
      sql
        .mockResolvedValueOnce({ records: [clinicRecord] })
        .mockResolvedValueOnce(ok);
      await patch('CLINIC_ADMIN').send({ notes: 'ok' }).expect(200);
      expect(sql.mock.calls[1][0]).toContain('clinic_admins');
      expect(sql.mock.calls[1][0]).toContain('"clinic"."is_active" = TRUE');
      sql
        .mockResolvedValueOnce({
          records: [
            {
              ...clinicRecord,
              pet_deleted_at: new Date(),
              clinic_is_active: false,
            },
          ],
        })
        .mockResolvedValueOnce(ok);
      await patch('ADMIN').send({ notes: 'ok' }).expect(200);
    });

    it.each([
      { pet_deleted_at: new Date() },
      { clinic_deleted_at: new Date() },
      { clinic_is_active: false },
    ])('denies clinic edits of archived history %#', async (flags) => {
      sql.mockResolvedValueOnce({ records: [{ ...clinicRecord, ...flags }] });
      await patch('CLINIC_ADMIN').send({ notes: 'ok' }).expect(403);
    });

    it('distinguishes hidden records from visible read-only records', async () => {
      await patch('CUSTOMER').send({ notes: 'ok' }).expect(404);
      for (const row of [
        clinicRecord,
        { ...current, v_created_by_user_id: id },
      ]) {
        sql.mockResolvedValueOnce({ records: [row] });
        await patch('ADMIN', 'CUSTOMER')
          .query({ scope: 'mine' })
          .send({ notes: 'ok' })
          .expect(403);
      }
    });

    it.each([
      { rows: [], status: 404 },
      { rows: [clinicRecord], status: 403 },
      { rows: [current], status: 409 },
    ])(
      'rechecks access on a missed write ($status)',
      async ({ rows, status }) => {
        sql
          .mockResolvedValueOnce({ records: [current] })
          .mockResolvedValueOnce({ affected: 0, records: [] })
          .mockResolvedValueOnce({ records: rows });
        const res = await patch('CUSTOMER')
          .set('Accept-Language', 'vi')
          .send({ notes: 'ok' })
          .expect(status);
        if (status === 409) expect(res.body.message).toContain('tải lại');
      },
    );

    it('reports the existing vaccine index conflict in English', async () => {
      const driver = Object.assign(new Error('duplicate'), {
        code: '23505',
        constraint: 'uq_vaccination_active_pet_vaccine_date',
      });
      sql
        .mockResolvedValueOnce({ records: [current] })
        .mockRejectedValueOnce(new QueryFailedError('UPDATE', [], driver));
      await patch('ADMIN')
        .send({ vaccine_name: 'DHPP' })
        .expect(409)
        .expect(/already has a record/);
    });
  });

  describe('GET /api/vaccinations/:id', () => {
    const details = (roles: string[], recordId = id) =>
      request(app.getHttpServer())
        .get('/api/vaccinations/' + recordId)
        .auth(jwt.sign({ sub: viewer, roles, jti: 'test' }), {
          type: 'bearer',
        });
    const record = {
      v_id: id,
      v_vaccine_name: 'Rabies',
      v_administered_at: '2026-03-01',
      v_next_due_at: null,
      v_administering_clinic_name: null,
      v_medical_record_id: null,
      v_batch_number: 'B01',
      v_notes: null,
      v_created_at: new Date('2026-03-01T01:00:00Z'),
      v_updated_at: new Date('2026-03-02T01:00:00Z'),
      pet_id: viewer,
      pet_name: 'Milo',
      pet_species: 'Dog',
      pet_avatar_url: null,
      clinic_id: null,
      clinic_name: null,
    };
    it('rejects unauthenticated requests, invalid IDs and unsupported queries before reading records', async () => {
      await request(app.getHttpServer())
        .get('/api/vaccinations/' + id)
        .expect(401);
      await details(['ADMIN'], 'bad')
        .set('Accept-Language', 'vi')
        .expect(400)
        .expect(/Mã bản ghi tiêm chủng không hợp lệ/);
      await details(['CUSTOMER']).query({ page: 1 }).expect(400);
      await details(['CUSTOMER']).query({ scope: 'bad' }).expect(400);
      await details(['ADMIN', 'CUSTOMER']).expect(400);
      await details(['CUSTOMER']).query({ scope: 'all' }).expect(403);
      await details(['OTHER']).expect(403);
      expect(sql).not.toHaveBeenCalled();
    });

    it.each(['CUSTOMER', 'CLINIC_ADMIN', 'ADMIN'])(
      'returns the same 404 for a missing or excluded record as %s',
      async (role) => {
        await details([role])
          .set('Accept-Language', 'en')
          .expect(404)
          .expect(/Vaccination record not found/);
        expect(sql).toHaveBeenCalledTimes(1);
        const [query, params] = sql.mock.calls[0];
        expect(query).toContain('"v"."deleted_at" IS NULL');
        expect(query).toContain('"v"."id" =');
        expect(params).toContain(id);
        if (role === 'CUSTOMER') {
          expect(query).toContain('"pet"."owner_user_id" =');
          expect(query).toContain('"pet"."deleted_at" IS NULL');
        }
        if (role === 'CLINIC_ADMIN')
          expect(query).toContain('"v"."recorded_by_clinic_id" IN (SELECT');
      },
    );

    it.each([
      { source: 'SELF_REPORTED', creator: viewer, allowed: true },
      { source: 'SELF_REPORTED', creator: id, allowed: false },
      { source: 'CLINIC_RECORDED', creator: viewer, allowed: false },
      { source: 'ADMIN_RECORDED', creator: viewer, allowed: false },
    ])(
      'uses only mine permissions for $source recorded by $creator',
      async ({ source, creator, allowed }) => {
        sql.mockResolvedValue({
          records: [
            { ...record, v_source: source, v_created_by_user_id: creator },
          ],
        });
        const res = await details(['ADMIN', 'CUSTOMER'])
          .query({ scope: 'mine' })
          .expect(200);
        expect(res.body).toMatchObject({
          code: 200,
          data: {
            id,
            source,
            pet: { name: 'Milo' },
            recorded_by_clinic: null,
            medical_record_id: null,
            batch_number: 'B01',
            notes: null,
            created_at: record.v_created_at.toISOString(),
            updated_at: record.v_updated_at.toISOString(),
            can_edit: allowed,
            can_delete: allowed,
          },
        });
        expect(res.text).not.toMatch(
          /created_by_user_id|deleted_at|owner_user_id/,
        );
        expect(sql.mock.calls[0][0]).toContain('"pet"."owner_user_id" =');
      },
    );
    it.each([true, false])(
      'keeps delete permission for clinic staff when clinic activity is %s',
      async (active) => {
        sql.mockResolvedValue({
          records: [
            {
              ...record,
              v_source: 'CLINIC_RECORDED',
              v_created_by_user_id: id,
              clinic_id: id,
              clinic_name: 'Sunrise',
              clinic_is_active: active,
            },
          ],
        });
        const res = await details(['CUSTOMER', 'CLINIC_ADMIN'])
          .query({ scope: 'clinic' })
          .expect(200);
        expect(res.body).toMatchObject({
          data: {
            recorded_by_clinic: { id, name: 'Sunrise' },
            can_edit: active,
            can_delete: true,
          },
        });
        expect(sql.mock.calls[0][0]).toContain('clinic_admins');
      },
    );
    it('infers all for an admin with a single role', async () => {
      sql.mockResolvedValue({
        records: [
          { ...record, v_source: 'SELF_REPORTED', v_created_by_user_id: id },
        ],
      });
      const res = await details(['ADMIN']).expect(200);
      expect(res.body).toMatchObject({
        data: { can_edit: true, can_delete: true },
      });
    });
  });
});
