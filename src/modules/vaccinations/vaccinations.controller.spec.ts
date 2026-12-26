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
    it('allows clinic staff to manage a record created by another member of the same clinic', async () => {
      sql.mockResolvedValue({
        records: [
          {
            ...record,
            v_source: 'CLINIC_RECORDED',
            v_created_by_user_id: id,
            clinic_id: id,
            clinic_name: 'Sunrise',
          },
        ],
      });
      const res = await details(['CUSTOMER', 'CLINIC_ADMIN'])
        .query({ scope: 'clinic' })
        .expect(200);
      expect(res.body).toMatchObject({
        data: {
          recorded_by_clinic: { id, name: 'Sunrise' },
          can_edit: true,
          can_delete: true,
        },
      });
      expect(sql.mock.calls[0][0]).toContain('clinic_admins');
    });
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
