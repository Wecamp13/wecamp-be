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
import { DataSource, getMetadataArgsStorage } from 'typeorm';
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

describe('GET medical-records/:medicalRecordId/prescription', () => {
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
      (query: string, params?: unknown) => Promise<{ records: object[] }>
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
});
