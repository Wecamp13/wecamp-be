import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  AcceptLanguageResolver,
  I18nModule,
  I18nValidationExceptionFilter,
  I18nValidationPipe,
} from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, type FindManyOptions } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicsAuthReader } from '../clinics/clinics-auth.reader.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { ClinicAssignmentGuard } from './guards/clinic-assignment.guard.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';
import { ClinicServicesController } from './clinic-services.controller.js';
import { ClinicServicesService } from './clinic-services.service.js';
import { ClinicServiceStatusService } from './clinic-service-status.service.js';

describe('Clinic services API', () => {
  const secret = 'clinic-services-endpoint-test-secret';
  const jwt = new JwtService({ secret });
  const findClinic = vi.fn<(where: { id: string }) => unknown>();
  const findServices = vi.fn<
    (
      options: FindManyOptions<ClinicServiceEntity>,
    ) => Promise<[ClinicServiceEntity[], number]>
  >();
  const findService = vi.fn<
    (where: { id: string; clinic_id: string; is_active?: boolean }) => Promise<ClinicServiceEntity | null>
  >();
  const updateServiceStatus = vi.fn();
  const findClinicAdmin =
    vi.fn<(where: { user_id: string; clinic_id: string }) => unknown>();
  const clinicId = '10000000-0000-4000-8000-000000000001';
  const otherClinicId = '10000000-0000-4000-8000-000000000002';
  const clinicService = Object.assign(new ClinicServiceEntity(), {
    id: '20000000-0000-4000-8000-000000000001',
    clinic_id: clinicId,
    name: 'Consultation',
    description: null,
    symptoms: null,
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
  });
  const inactiveService = Object.assign(new ClinicServiceEntity(), clinicService, {
    id: '20000000-0000-4000-8000-000000000002',
    is_active: false,
  });
  const otherClinicService = Object.assign(new ClinicServiceEntity(), clinicService, {
    id: '20000000-0000-4000-8000-000000000003',
    clinic_id: otherClinicId,
  });
  const transactionClinicRepository = {
    findOne: vi.fn(),
  };
  const transactionClinicAdminRepository = {
    findOne: vi.fn(),
  };
  const transactionAppointmentRepository = {
    exists: vi.fn(),
  };
  const transactionClinicServiceRepository = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    findOneBy: vi.fn(),
  };
  const transactionManager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === ClinicEntity) {
        return transactionClinicRepository;
      }

      if (entity === ClinicAdminEntity) {
        return transactionClinicAdminRepository;
      }

      if (entity === AppointmentEntity) {
        return transactionAppointmentRepository;
      }

      return transactionClinicServiceRepository;
    }),
  };
  const transaction = vi.fn(
    async (
      callback: (manager: typeof transactionManager) => Promise<unknown>,
    ) => callback(transactionManager),
  );
  const dataSource = { transaction };
  let app: INestApplication<App>;

  const token = (
    roles: RoleEnum[] = [],
    sub = 'clinic-services-test-user',
  ) => jwt.sign({ sub, roles, jti: 'test-token' });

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
        { provide: ClinicServiceStatusService, useValue: { updateStatus: updateServiceStatus } },
        { provide: ClinicsAuthReader, useValue: { read: vi.fn().mockResolvedValue(undefined) } },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(ClinicEntity),
          useValue: { findOneBy: findClinic },
        },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: {
            findAndCount: findServices,
            findOneBy: findService,
          },
        },
        {
          provide: getRepositoryToken(ClinicAdminEntity),
          useValue: { findOneBy: findClinicAdmin },
        },
        ClinicAssignmentGuard,
        { provide: DataSource, useValue: dataSource },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
      ],
    }).compile();

    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new I18nValidationPipe({ transform: true, whitelist: true }),
    );
    app.useGlobalFilters(
      new I18nValidationExceptionFilter({ detailedErrors: false }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  beforeEach(() => {
    updateServiceStatus.mockReset();
    findClinic.mockReset();
    findClinic.mockImplementation(({ id }) =>
      [clinicId, otherClinicId].includes(id)
        ? { id, is_active: true }
        : null,
    );
    findClinicAdmin.mockReset();
    findClinicAdmin.mockImplementation(({ user_id, clinic_id }) =>
      user_id === 'assigned-clinic-admin' && clinic_id === clinicId
        ? { user_id, clinic_id }
        : null,
    );
    findServices.mockReset();
    findServices.mockImplementation(async ({ where }) => {
      if (Array.isArray(where) || !where) {
        throw new Error('Expected clinic and active filters');
      }

      const items = [clinicService, inactiveService, otherClinicService].filter(
        (service) =>
          service.clinic_id === where.clinic_id &&
          (where.is_active === undefined || service.is_active === where.is_active),
      );
      return [items, items.length];
    });
    findService.mockReset();
    findService.mockImplementation(async ({ id, clinic_id, is_active }) =>
      [clinicService, inactiveService, otherClinicService].find(
        (service) =>
          service.id === id &&
          service.clinic_id === clinic_id &&
          (is_active === undefined || service.is_active === is_active),
      ) ?? null,
    );
    transactionClinicRepository.findOne.mockReset();
    transactionClinicRepository.findOne.mockResolvedValue({
      id: clinicId,
      is_active: true,
    });
    transactionClinicAdminRepository.findOne.mockReset();
    transactionClinicAdminRepository.findOne.mockImplementation(
      ({ where }) =>
        where.user_id === 'assigned-clinic-admin' &&
        where.clinic_id === clinicId
          ? { user_id: where.user_id, clinic_id: where.clinic_id }
          : null,
    );
    transactionClinicServiceRepository.create.mockImplementation(
      (values: Record<string, unknown>) => ({
        ...values,
        id: '20000000-0000-4000-8000-000000000010',
        created_at: new Date('2026-01-03T00:00:00.000Z'),
        updated_at: new Date('2026-01-03T00:00:00.000Z'),
      }),
    );
    transactionClinicServiceRepository.save.mockImplementation(
      async (service: Record<string, unknown>) => service,
    );
    transactionClinicServiceRepository.findOne.mockResolvedValue(
      clinicService,
    );
    transactionClinicServiceRepository.update.mockResolvedValue({
      affected: 1,
    });
    transactionClinicServiceRepository.findOneBy.mockResolvedValue(
      clinicService,
    );
    transactionAppointmentRepository.exists.mockReset();
    transactionAppointmentRepository.exists.mockResolvedValue(false);
    transactionClinicServiceRepository.create.mockClear();
    transactionClinicServiceRepository.save.mockClear();
    transactionClinicServiceRepository.findOne.mockClear();
    transactionClinicServiceRepository.update.mockClear();
    transactionClinicServiceRepository.findOneBy.mockClear();
    transaction.mockClear();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  it('returns only active services belonging to the requested clinic', async () => {
    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services`)
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [
            {
              id: clinicService.id,
              clinic_id: clinicService.clinic_id,
              name: clinicService.name,
              description: clinicService.description,
              symptoms: clinicService.symptoms,
              price: 50,
              duration_minutes: clinicService.duration_minutes,
              is_active: clinicService.is_active,
              created_at: clinicService.created_at.toISOString(),
              updated_at: clinicService.updated_at.toISOString(),
            },
          ],
          meta: { page: 1, limit: 10, total: 1, total_pages: 1 },
        },
      });

    expect(findClinic).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
    expect(findServices).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true, deleted_at: expect.anything() },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: 0,
      take: 10,
    });
  });

  it('returns an empty page when a clinic has no active services', async () => {
    findServices.mockResolvedValue([[], 0]);

    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services`)
      .auth(token(), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [],
          meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
        },
      });
  });

  it('returns the requested page and pagination metadata', async () => {
    findServices.mockResolvedValue([[clinicService], 21]);

    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services?page=2&limit=10`)
      .auth(token(), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [
            {
              id: clinicService.id,
              clinic_id: clinicService.clinic_id,
              name: clinicService.name,
              description: clinicService.description,
              symptoms: clinicService.symptoms,
              price: 50,
              duration_minutes: clinicService.duration_minutes,
              is_active: clinicService.is_active,
              created_at: clinicService.created_at.toISOString(),
              updated_at: clinicService.updated_at.toISOString(),
            },
          ],
          meta: { page: 2, limit: 10, total: 21, total_pages: 3 },
        },
      });

    expect(findServices).toHaveBeenCalledExactlyOnceWith({
      where: { clinic_id: clinicId, is_active: true, deleted_at: expect.anything() },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: 10,
      take: 10,
    });
  });

  it('rejects invalid pagination query values', async () => {
    await request(app.getHttpServer())
      .get(`/api/clinics/${clinicId}/services?page=0&limit=101`)
      .auth(token(), { type: 'bearer' })
      .expect(400);

    expect(findClinic).not.toHaveBeenCalled();
    expect(findServices).not.toHaveBeenCalled();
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
        expect.objectContaining({
          in: 'query',
          name: 'page',
          required: false,
        }),
        expect.objectContaining({
          in: 'query',
          name: 'limit',
          required: false,
        }),
      ]),
      responses: {
        '200': {},
        '400': {},
        '404': {},
      },
    });
  });

  describe('GET /api/clinics/:clinicId/services/:serviceId', () => {
    it('returns the full details of an active service in the requested clinic', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${clinicId}/services/${clinicService.id}`)
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            id: clinicService.id,
            clinic_id: clinicService.clinic_id,
            name: clinicService.name,
            description: clinicService.description,
            symptoms: clinicService.symptoms,
            price: 50,
            duration_minutes: clinicService.duration_minutes,
            is_active: clinicService.is_active,
            created_at: clinicService.created_at.toISOString(),
            updated_at: clinicService.updated_at.toISOString(),
          },
        });

      expect(findClinic).toHaveBeenCalledExactlyOnceWith({ id: clinicId });
      expect(findService).toHaveBeenCalledExactlyOnceWith({
        id: clinicService.id,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
        is_active: true,
      });
    });

    it.each([
      {
        requestedClinicId: 'invalid-clinic-id',
        requestedServiceId: clinicService.id,
        message: 'The clinic ID is invalid.',
      },
      {
        requestedClinicId: clinicId,
        requestedServiceId: 'invalid-service-id',
        message: 'The service ID is invalid.',
      },
    ])(
      'rejects malformed path UUIDs before querying repositories',
      async ({ requestedClinicId, requestedServiceId, message }) => {
        await request(app.getHttpServer())
          .get(
            `/api/clinics/${requestedClinicId}/services/${requestedServiceId}`,
          )
          .auth(token(), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(findClinic).not.toHaveBeenCalled();
        expect(findService).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['a missing service', '30000000-0000-4000-8000-000000000001'],
      ['a service owned by another clinic', otherClinicService.id],
    ])('returns 404 for %s', async (_description, requestedServiceId) => {
      await request(app.getHttpServer())
        .get(
          `/api/clinics/${clinicId}/services/${requestedServiceId}`,
        )
        .auth(token(), { type: 'bearer' })
        .expect(404, {
          statusCode: 404,
          message: 'Service not found.',
          error: 'Not Found',
        });

      expect(findService).toHaveBeenCalledExactlyOnceWith({
        id: requestedServiceId,
        clinic_id: clinicId,
        deleted_at: expect.anything(),
        is_active: true,
      });
    });

    it('returns 404 for inactive services', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${clinicId}/services/${inactiveService.id}`)
        .auth(token(), { type: 'bearer' })
        .expect(404, {
          statusCode: 404,
          message: 'Service not found.',
          error: 'Not Found',
        });
    });

    it('returns 404 without querying services when the clinic is inactive', async () => {
      findClinic.mockResolvedValue({ id: clinicId, is_active: false });

      await request(app.getHttpServer())
        .get(`/api/clinics/${clinicId}/services/${clinicService.id}`)
        .auth(token(), { type: 'bearer' })
        .expect(404, {
          statusCode: 404,
          message: 'Clinic not found.',
          error: 'Not Found',
        });

      expect(findService).not.toHaveBeenCalled();
    });

    it('returns 404 when the parent clinic does not exist', async () => {
      findClinic.mockResolvedValue(null);

      await request(app.getHttpServer())
        .get(`/api/clinics/${clinicId}/services/${clinicService.id}`)
        .auth(token(), { type: 'bearer' })
        .expect(404, {
          statusCode: 404,
          message: 'Clinic not found.',
          error: 'Not Found',
        });

      expect(findService).not.toHaveBeenCalled();
    });

    it('returns the standard 500 error payload for service repository failures', async () => {
      findService.mockRejectedValue(new Error('database unavailable'));

      await request(app.getHttpServer())
        .get(`/api/clinics/${clinicId}/services/${clinicService.id}`)
        .auth(token(), { type: 'bearer' })
        .expect(500, {
          statusCode: 500,
          message: 'Internal server error',
        });
    });

    it('documents both UUID parameters and the service details response', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );

      expect(
        document.paths['/api/clinics/{clinicId}/services/{serviceId}']?.get,
      ).toMatchObject({
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'clinicId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
          expect.objectContaining({
            in: 'path',
            name: 'serviceId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': {},
          '400': {},
          '404': {},
        },
      });
    });

    describe('POST /api/clinics/:clinicId/services', () => {
      it('allows ADMIN to create a service linked to the clinic path', async () => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({
            name: '  General consultation  ',
            description: null,
            symptoms: '  Sốt, nôn  ',
            price: 50,
            duration_minutes: 30,
            clinic_id: otherClinicId,
          })
          .expect(201, {
            code: 201,
            message: 'Success',
            data: {
              id: '20000000-0000-4000-8000-000000000010',
              clinic_id: clinicId,
              name: 'General consultation',
              description: null,
              symptoms: 'Sốt, nôn',
              price: 50,
              duration_minutes: 30,
              is_active: true,
              created_at: '2026-01-03T00:00:00.000Z',
              updated_at: '2026-01-03T00:00:00.000Z',
            },
          });

        expect(transaction).toHaveBeenCalledOnce();
        expect(transactionClinicServiceRepository.create).toHaveBeenCalledWith({
          clinic_id: clinicId,
          name: 'General consultation',
          description: null,
          symptoms: 'Sốt, nôn',
          price: '50',
          duration_minutes: 30,
          is_active: true,
        });
        expect(transactionClinicAdminRepository.findOne).not.toHaveBeenCalled();
      });

      it('allows a CLINIC_ADMIN assigned to the requested clinic', async () => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(
            token([RoleEnum.CLINIC_ADMIN], 'assigned-clinic-admin'),
            { type: 'bearer' },
          )
          .send({
            name: 'Grooming',
            price: 25,
            duration_minutes: 45,
            is_active: false,
          })
          .expect(201);

        expect(findClinicAdmin).toHaveBeenCalledExactlyOnceWith({
          user_id: 'assigned-clinic-admin',
          clinic_id: clinicId,
        });
        expect(transactionClinicAdminRepository.findOne).toHaveBeenCalledWith({
          where: { user_id: 'assigned-clinic-admin', clinic_id: clinicId },
          lock: { mode: 'pessimistic_read' },
        });
      });

      it('rejects unauthenticated callers', async () => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(401);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects callers without an allowed role', async () => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.CUSTOMER]), { type: 'bearer' })
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(403);

        expect(findClinicAdmin).not.toHaveBeenCalled();
        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects unassigned clinic admins before opening a transaction', async () => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.CLINIC_ADMIN], 'unassigned-clinic-admin'), {
            type: 'bearer',
          })
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(403);

        expect(transaction).not.toHaveBeenCalled();
      });

      it.each([
        [{ price: 10, duration_minutes: 15 }],
        [{ name: '   ', price: 10, duration_minutes: 15 }],
        [{ name: 'Consultation', price: -1, duration_minutes: 15 }],
        [{ name: 'Consultation', price: '10', duration_minutes: 15 }],
        [{ name: 'Consultation', price: 10, duration_minutes: 0 }],
        [{ name: 'Consultation', price: 10, duration_minutes: 1.5 }],
        [
          {
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
            is_active: 'true',
          },
        ],
        [
          {
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
            is_active: null,
          },
        ],
        [
          {
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
            symptoms: 123,
          },
        ],
        [
          {
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
            symptoms: 'x'.repeat(1001),
          },
        ],
      ])('rejects invalid service payloads before persistence', async (body) => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send(body)
          .expect(400);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects malformed clinic IDs', async () => {
        await request(app.getHttpServer())
          .post('/api/clinics/not-a-uuid/services')
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(400);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('returns 404 for a missing clinic', async () => {
        transactionClinicRepository.findOne.mockResolvedValue(null);

        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(404);

        expect(transactionClinicServiceRepository.save).not.toHaveBeenCalled();
      });

      it('returns 500 and propagates save failures through the transaction', async () => {
        transactionClinicServiceRepository.save.mockRejectedValue(
          new Error('database unavailable'),
        );

        await request(app.getHttpServer())
          .post(`/api/clinics/${clinicId}/services`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({
            name: 'Consultation',
            price: 10,
            duration_minutes: 15,
          })
          .expect(500, {
            statusCode: 500,
            message: 'Internal server error',
          });

        expect(transaction).toHaveBeenCalledOnce();
        expect(transactionClinicServiceRepository.save).toHaveBeenCalledOnce();
      });
    });

    describe('PATCH /api/clinics/:clinicId/services/:serviceId', () => {
      it('allows ADMIN to partially update a service without changing omitted fields', async () => {
        const updatedService = Object.assign(new ClinicServiceEntity(), clinicService, {
          name: 'Updated consultation',
          updated_at: new Date('2026-01-03T00:00:00.000Z'),
        });
        transactionClinicServiceRepository.findOneBy.mockResolvedValue(
          updatedService,
        );

        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({ name: '  Updated consultation  ' })
          .expect(200, {
            code: 200,
            message: 'Success',
            data: {
              id: clinicService.id,
              clinic_id: clinicService.clinic_id,
              name: 'Updated consultation',
              description: clinicService.description,
              symptoms: clinicService.symptoms,
              price: 50,
              duration_minutes: clinicService.duration_minutes,
              is_active: clinicService.is_active,
              created_at: clinicService.created_at.toISOString(),
              updated_at: updatedService.updated_at.toISOString(),
            },
          });

        expect(transactionClinicServiceRepository.update).toHaveBeenCalledOnce();
        const [where, changes] =
          transactionClinicServiceRepository.update.mock.calls[0];
        expect(where).toMatchObject({
          id: clinicService.id,
          clinic_id: clinicId,
          deleted_at: expect.anything(),
        });
        expect(changes).toMatchObject({
          name: 'Updated consultation',
          updated_at: expect.any(Date),
        });
        expect(changes).not.toHaveProperty('price');
        expect(changes).not.toHaveProperty('description');
        expect(changes).not.toHaveProperty('symptoms');
        expect(transactionClinicServiceRepository.findOneBy).toHaveBeenCalledWith(
          {
            id: clinicService.id,
            clinic_id: clinicId,
            deleted_at: expect.anything(),
          },
        );
      });

      it('allows an assigned CLINIC_ADMIN to clear the description and symptoms without changing status', async () => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(
            token([RoleEnum.CLINIC_ADMIN], 'assigned-clinic-admin'),
            { type: 'bearer' },
          )
          .send({ description: null, symptoms: '   ' })
          .expect(200);

        expect(findClinicAdmin).toHaveBeenCalledExactlyOnceWith({
          user_id: 'assigned-clinic-admin',
          clinic_id: clinicId,
        });
        expect(transactionClinicServiceRepository.update).toHaveBeenCalledWith(
          {
            id: clinicService.id,
            clinic_id: clinicId,
            deleted_at: expect.anything(),
          },
          expect.objectContaining({
            description: null,
            symptoms: null,
            updated_at: expect.any(Date),
          }),
        );
      });

      it('rejects unauthenticated callers', async () => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .send({ name: 'Updated' })
          .expect(401);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects callers without an allowed role', async () => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.CUSTOMER]), { type: 'bearer' })
          .send({ name: 'Updated' })
          .expect(403);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects unassigned clinic admins', async () => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.CLINIC_ADMIN], 'unassigned-clinic-admin'), {
            type: 'bearer',
          })
          .send({ name: 'Updated' })
          .expect(403);

        expect(transaction).not.toHaveBeenCalled();
        expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
      });

      it.each([
        ['invalid clinic ID', 'not-a-uuid', clinicService.id],
        [ 'invalid service ID', clinicId, 'not-a-uuid'],
      ])('rejects an %s', async (_label, requestedClinicId, requestedServiceId) => {
        await request(app.getHttpServer())
          .patch(
            `/api/clinics/${requestedClinicId}/services/${requestedServiceId}`,
          )
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({ name: 'Updated' })
          .expect(400);

        expect(transaction).not.toHaveBeenCalled();
      });

      it.each([
        {},
        { id: clinicService.id },
        { clinic_id: otherClinicId },
        { name: 'Updated', id: clinicService.id },
        { unexpected_field: true },
        { name: '   ' },
        { price: -1 },
        { price: '50' },
        { duration_minutes: 0 },
        { duration_minutes: 1.5 },
        { is_active: false },
        { is_active: null },
        { description: 123 },
        { symptoms: 123 },
        { symptoms: 'x'.repeat(1001) },
      ])('rejects invalid or immutable patch bodies', async (body) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send(body)
          .expect(400);

        expect(transaction).not.toHaveBeenCalled();
        expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
      });

      it.each([
        ['a missing service', '30000000-0000-4000-8000-000000000001'],
        ['a service owned by another clinic', otherClinicService.id],
      ])('returns 404 for %s', async (_label, requestedServiceId) => {
        transactionClinicServiceRepository.update.mockResolvedValue({
          affected: 0,
        });

        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${requestedServiceId}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({ name: 'Updated' })
          .expect(404);

        expect(transactionClinicServiceRepository.update).toHaveBeenCalledWith(
          {
            id: requestedServiceId,
            clinic_id: clinicId,
            deleted_at: expect.anything(),
          },
          expect.objectContaining({ name: 'Updated' }),
        );
        expect(transactionClinicServiceRepository.findOneBy).not.toHaveBeenCalled();
      });

      it('returns 500 for an update database failure', async () => {
        transactionClinicServiceRepository.update.mockRejectedValue(
          new Error('database unavailable'),
        );

        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .send({ name: 'Updated' })
          .expect(500, {
            statusCode: 500,
            message: 'Internal server error',
          });

        expect(transaction).toHaveBeenCalledOnce();
      });
    });

    describe('DELETE /api/clinics/:clinicId/services/:serviceId', () => {
      it('requires an authenticated ADMIN and soft-deletes a service without active appointments', async () => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .expect(200, { code: 200, message: 'Success', data: null });

        expect(transactionClinicServiceRepository.findOne).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              id: clinicService.id,
              clinic_id: clinicId,
              deleted_at: expect.anything(),
            }),
            lock: { mode: 'pessimistic_write' },
          }),
        );
        expect(transactionAppointmentRepository.exists).toHaveBeenCalledOnce();
        expect(transactionClinicServiceRepository.update).toHaveBeenCalledWith(
          {
            id: clinicService.id,
            clinic_id: clinicId,
            deleted_at: expect.anything(),
          },
          {
            deleted_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        );
        expect(transactionClinicServiceRepository.save).not.toHaveBeenCalled();
      });

      it('returns 409 and keeps the service when pending or confirmed appointments exist', async () => {
        transactionAppointmentRepository.exists.mockResolvedValue(true);

        const response = await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .expect(409);

        expect(response.body).toMatchObject({
          code: 'SERVICE_HAS_ACTIVE_APPOINTMENTS',
          message:
            'Resolve pending or confirmed appointments before removing this service.',
        });
        expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
      });

      it('checks assignment for CLINIC_ADMIN and preserves appointment history on delete', async () => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(
            token([RoleEnum.CLINIC_ADMIN], 'assigned-clinic-admin'),
            { type: 'bearer' },
          )
          .expect(200, { code: 200, message: 'Success', data: null });

        expect(findClinicAdmin).toHaveBeenCalledExactlyOnceWith({
          user_id: 'assigned-clinic-admin',
          clinic_id: clinicId,
        });
        expect(transactionClinicAdminRepository.findOne).toHaveBeenCalledWith({
          where: { user_id: 'assigned-clinic-admin', clinic_id: clinicId },
          lock: { mode: 'pessimistic_read' },
        });
        expect(transactionClinicServiceRepository.update).toHaveBeenCalledOnce();
      });

      it('rejects unauthenticated callers', async () => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .expect(401);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects callers without an allowed role', async () => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.CUSTOMER]), { type: 'bearer' })
          .expect(403);

        expect(transaction).not.toHaveBeenCalled();
      });

      it('rejects unassigned clinic admins', async () => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.CLINIC_ADMIN], 'unassigned-clinic-admin'), {
            type: 'bearer',
          })
          .expect(403);

        expect(transaction).not.toHaveBeenCalled();
        expect(transactionClinicServiceRepository.findOne).not.toHaveBeenCalled();
      });

      it.each([
        ['invalid clinic ID', 'not-a-uuid', clinicService.id],
        ['invalid service ID', clinicId, 'not-a-uuid'],
      ])(
        'rejects an %s',
        async (_label, requestedClinicId, requestedServiceId) => {
          await request(app.getHttpServer())
            .delete(
              `/api/clinics/${requestedClinicId}/services/${requestedServiceId}`,
            )
            .auth(token([RoleEnum.ADMIN], 'system-admin'), {
              type: 'bearer',
            })
            .expect(400);

          expect(transaction).not.toHaveBeenCalled();
        },
      );

      it('returns 404 when no active service belongs to the requested clinic', async () => {
        transactionClinicServiceRepository.findOne.mockResolvedValue(null);

        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .expect(404);

        expect(transactionClinicServiceRepository.findOne).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              id: clinicService.id,
              clinic_id: clinicId,
              deleted_at: expect.anything(),
            }),
          }),
        );
        expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
      });

      it('returns 500 for service lookup failures', async () => {
        transactionClinicServiceRepository.findOne.mockRejectedValue(
          new Error('database unavailable'),
        );

        await request(app.getHttpServer())
          .delete(`/api/clinics/${clinicId}/services/${clinicService.id}`)
          .auth(token([RoleEnum.ADMIN], 'system-admin'), { type: 'bearer' })
          .expect(500, {
            statusCode: 500,
            message: 'Internal server error',
          });

        expect(transactionClinicServiceRepository.update).not.toHaveBeenCalled();
      });
    });
  });
  describe('PATCH /api/clinics/:clinicId/services/:serviceId/status', () => {
    const serviceId = clinicService.id;
    const updatedService = {
      id: serviceId,
      clinic_id: clinicId,
      name: clinicService.name,
      description: null,
      price: 50,
      duration_minutes: 30,
      is_active: false,
      created_at: clinicService.created_at.toISOString(),
      updated_at: '2026-01-03T00:00:00.000Z',
    };

    it('routes an authorized status update to the status service', async () => {
      updateServiceStatus.mockResolvedValueOnce(updatedService);
      await request(app.getHttpServer())
        .patch(`/api/clinics/${clinicId}/services/${serviceId}/status`)
        .auth(token([RoleEnum.ADMIN]), { type: 'bearer' })
        .send({ is_active: false })
        .expect(200, { code: 200, message: 'Success', data: updatedService });
      expect(updateServiceStatus).toHaveBeenCalledWith(
        clinicId,
        serviceId,
        false,
        expect.objectContaining({ roles: [RoleEnum.ADMIN] }),
      );
    });

    it.each([undefined, null, 'false', 0])(
      'rejects invalid is_active values (%s)',
      async (isActive) => {
        const body = isActive === undefined ? {} : { is_active: isActive };
        await request(app.getHttpServer())
          .patch(`/api/clinics/${clinicId}/services/${serviceId}/status`)
          .auth(token([RoleEnum.ADMIN]), { type: 'bearer' })
          .send(body)
          .expect(400);
        expect(updateServiceStatus).not.toHaveBeenCalled();
      },
    );

    it('rejects invalid clinic and service UUIDs', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/not-a-uuid/services/${serviceId}/status`)
        .auth(token([RoleEnum.ADMIN]), { type: 'bearer' })
        .send({ is_active: false })
        .expect(400);
      await request(app.getHttpServer())
        .patch(`/api/clinics/${clinicId}/services/not-a-uuid/status`)
        .auth(token([RoleEnum.ADMIN]), { type: 'bearer' })
        .send({ is_active: false })
        .expect(400);
    });
  });


});
