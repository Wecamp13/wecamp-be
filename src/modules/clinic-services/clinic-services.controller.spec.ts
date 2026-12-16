import { fileURLToPath } from 'node:url';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { FindManyOptions } from 'typeorm';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';
import { ClinicServicesController } from './clinic-services.controller.js';
import { ClinicServicesService } from './clinic-services.service.js';

describe('Clinic services API', () => {
  const secret = 'clinic-services-endpoint-test-secret';
  const jwt = new JwtService({ secret });
  const findClinic = vi.fn<(where: { id: string }) => unknown>();
  const findServices =
    vi.fn<(options: FindManyOptions<ClinicServiceEntity>) => unknown>();
  const clinicId = '10000000-0000-4000-8000-000000000001';
  const otherClinicId = '10000000-0000-4000-8000-000000000002';
  const clinicService = {
    id: '20000000-0000-4000-8000-000000000001',
    clinic_id: clinicId,
    name: 'Consultation',
    description: null,
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
  };
  const inactiveService = {
    ...clinicService,
    id: '20000000-0000-4000-8000-000000000002',
    is_active: false,
  };
  const otherClinicService = {
    ...clinicService,
    id: '20000000-0000-4000-8000-000000000003',
    clinic_id: otherClinicId,
  };
  let app: INestApplication<App>;

  const token = () =>
    jwt.sign({ sub: 'clinic-services-test-user', roles: [], jti: 'test-token' });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', secret);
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
      controllers: [ClinicServicesController],
      providers: [
        ClinicServicesService,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(ClinicEntity),
          useValue: { findOneBy: findClinic },
        },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: { find: findServices },
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
      ],
    }).compile();

    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  beforeEach(() => {
    findClinic.mockReset();
    findClinic.mockImplementation(({ id }) =>
      [clinicId, otherClinicId].includes(id) ? { id } : null,
    );
    findServices.mockReset();
    findServices.mockImplementation(({ where }) => {
      if (Array.isArray(where) || !where) {
        throw new Error('Expected clinic and active filters');
      }

      return [clinicService, inactiveService, otherClinicService].filter(
        (service) =>
          service.clinic_id === where.clinic_id &&
          service.is_active === where.is_active,
      );
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  it('returns only active services belonging to the requested clinic', async () => {
    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services`)
      .auth(token(), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: [
          {
            ...clinicService,
            price: 50,
            created_at: clinicService.created_at.toISOString(),
            updated_at: clinicService.updated_at.toISOString(),
          },
        ],
      });

    expect(findClinic).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
    expect(findServices).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true },
      order: { created_at: 'ASC', id: 'ASC' },
    });
  });

  it('returns an empty array when a clinic has no active services', async () => {
    findServices.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services`)
      .auth(token(), { type: 'bearer' })
      .expect(200, { code: 200, message: 'Success', data: [] });
  });

  it('rejects malformed UUIDs before querying either repository', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics/not-a-uuid/services')
      .auth(token(), { type: 'bearer' })
      .expect(400, {
        statusCode: 400,
        message: 'The clinic ID is invalid.',
        error: 'Bad Request',
      });

    expect(findClinic).not.toHaveBeenCalled();
    expect(findServices).not.toHaveBeenCalled();
  });

  it('returns 404 when the clinic does not exist', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics/30000000-0000-4000-8000-000000000001/services')
      .auth(token(), { type: 'bearer' })
      .expect(404, {
        statusCode: 404,
        message: 'Clinic not found.',
        error: 'Not Found',
      });

    expect(findServices).not.toHaveBeenCalled();
  });

  it('returns the standard 500 error payload for database failures', async () => {
    findClinic.mockRejectedValue(new Error('database unavailable'));

    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services`)
      .auth(token(), { type: 'bearer' })
      .expect(500, {
        statusCode: 500,
        message: 'Internal server error',
      });
  });

  it('documents the UUID path parameter and response DTO', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(
      document.paths['/api/clinics/{clinicId}/services']?.get,
    ).toMatchObject({
      parameters: expect.arrayContaining([
        expect.objectContaining({
          in: 'path',
          name: 'clinicId',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        }),
      ]),
      responses: {
        '200': {},
        '400': {},
        '401': {},
        '404': {},
      },
    });
  });
});
