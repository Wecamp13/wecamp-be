import { fileURLToPath } from 'node:url';
import {
  Logger,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { ClinicsAuthReader } from './clinics-auth.reader.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { ClinicsController } from './clinics.controller.js';
import { ClinicsService } from './clinics.service.js';
import { ClinicAdminEntity } from './entities/clinic-admin.entity.js';
import { ClinicEntity } from './entities/clinic.entity.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';

describe('Clinics API', () => {
  const secret = 'clinics-endpoint-test-secret';
  const jwt = new JwtService({ secret });
  const redisGet = vi.fn<(key: string) => Promise<string | null>>();
  const sunrise = clinic({
    id: 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10',
    name: 'Sunrise Pet Clinic',
    description: 'Full-service companion animal clinic',
    phone: '0901234567',
    email: 'hello@sunrisepet.example',
    address: '18 Nguyen Hue, District 1',
    city: 'Ho Chi Minh City',
    latitude: '10.75',
    longitude: '106.7',
    logo_url: 'https://placehold.co/256x256/png?text=Sunrise',
    is_active: true,
    created_at: '2024-03-01T00:00:00.000Z',
  });
  const riverside = clinic({
    id: '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814',
    name: 'Riverside Animal Care',
    description: null,
    phone: null,
    email: null,
    address: null,
    city: 'Hue',
    latitude: null,
    longitude: null,
    logo_url: null,
    is_active: true,
    created_at: '2024-01-01T00:00:00.000Z',
  });
  const closed = clinic({
    id: '8c1e0a44-5b27-4d6e-9f31-0a7c2b8e4d55',
    name: 'Closed Night Clinic',
    description: null,
    phone: null,
    email: null,
    address: null,
    city: 'Hue',
    latitude: '16.5',
    longitude: '107.6',
    logo_url: null,
    is_active: false,
    created_at: '2024-02-01T00:00:00.000Z',
  });
  const deleted = clinic({
    id: '91aa6c30-77b4-4e18-8d2f-6b0e5a1c9347',
    name: 'Deleted Clinic',
    description: 'Removed from the directory',
    phone: '0900000000',
    email: 'gone@example.com',
    address: '1 Le Loi',
    city: 'Hue',
    latitude: '16.4637',
    longitude: '107.5909',
    logo_url: 'https://example.com/deleted.png',
    is_active: true,
    created_at: '2023-12-01T00:00:00.000Z',
    deleted_at: new Date('2024-04-01T00:00:00.000Z'),
  });
  const rows = [sunrise, riverside, closed, deleted];
  const sunriseAdmin = clinicAdmin({
    user_id: 'a1b2c3d4-e5f6-4789-8abc-def012345678',
    clinic_id: sunrise.id,
    joined_at: '2024-03-02T00:00:00.000Z',
    email: 'lan.admin@sunrisepet.example',
    full_name: 'Lan Nguyen',
    phone: '0901111111',
    avatar_url: 'https://example.com/lan.png',
  });
  const sunriseAdminLater = clinicAdmin({
    user_id: 'b2c3d4e5-f6a7-4890-9bcd-ef0123456789',
    clinic_id: sunrise.id,
    joined_at: '2024-03-10T00:00:00.000Z',
    email: 'minh.admin@sunrisepet.example',
    full_name: 'Minh Tran',
    phone: null,
    avatar_url: null,
  });
  const closedAdmin = clinicAdmin({
    user_id: 'c3d4e5f6-a7b8-4901-8cde-f01234567890',
    clinic_id: closed.id,
    joined_at: '2024-02-02T00:00:00.000Z',
    email: 'closed.admin@example.com',
    full_name: 'Closed Clinic Admin',
    phone: '0902222222',
    avatar_url: null,
  });
  const adminRows = [sunriseAdmin, sunriseAdminLater, closedAdmin];
  const seededAdminRows = [...adminRows];

  interface RecordedQuery {
    wheres: Array<{ sql: string; params?: Record<string, unknown> }>;
    orderBy?: { field: string; direction: 'ASC' | 'DESC' };
    skip?: number;
    take?: number;
    withDeleted: boolean;
  }

  interface RecordedAdminQuery {
    joins: string[];
    wheres: Array<{ sql: string; params?: Record<string, unknown> }>;
    orderBy?: { field: string; direction: 'ASC' | 'DESC' };
    skip?: number;
    take?: number;
  }

  const queries: RecordedQuery[] = [];
  const createQueryBuilder = vi.fn(() => {
    const query: RecordedQuery = { wheres: [], withDeleted: false };
    queries.push(query);

    const qb = {
      andWhere(sql: string, params?: Record<string, unknown>) {
        query.wheres.push(params ? { sql, params } : { sql });
        return qb;
      },
      orderBy(field: string, direction: 'ASC' | 'DESC') {
        query.orderBy = { field, direction };
        return qb;
      },
      skip(value: number) {
        query.skip = value;
        return qb;
      },
      take(value: number) {
        query.take = value;
        return qb;
      },
      withDeleted() {
        query.withDeleted = true;
        return qb;
      },
      getMany() {
        return Promise.resolve(applyQuery(query, false).items);
      },
      getOne() {
        return Promise.resolve(applyQuery(query, false).items[0] ?? null);
      },
      getManyAndCount() {
        const result = applyQuery(query, true);
        return Promise.resolve([result.items, result.total]);
      },
    };

    return qb;
  });
  const adminQueries: RecordedAdminQuery[] = [];
  const adminCreateQueryBuilder = vi.fn(() => {
    const query: RecordedAdminQuery = { joins: [], wheres: [] };
    adminQueries.push(query);

    const qb = {
      innerJoinAndSelect(relation: string, alias: string) {
        query.joins.push(`${relation}:${alias}`);
        return qb;
      },
      andWhere(sql: string, params?: Record<string, unknown>) {
        query.wheres.push(params ? { sql, params } : { sql });
        return qb;
      },
      orderBy(field: string, direction: 'ASC' | 'DESC') {
        query.orderBy = { field, direction };
        return qb;
      },
      skip(value: number) {
        query.skip = value;
        return qb;
      },
      take(value: number) {
        query.take = value;
        return qb;
      },
      getMany() {
        return Promise.resolve(applyAdminQuery(query, false).items);
      },
      getManyAndCount() {
        const result = applyAdminQuery(query, true);
        return Promise.resolve([result.items, result.total]);
      },
    };

    return qb;
  });
  const createdClinicId = 'c4e8a1b0-2f67-4d93-8e15-0a6b7c9d2e41';
  const createdAt = new Date('2026-12-16T12:00:00.000Z');
  const create = vi.fn((values: Partial<ClinicEntity>) => ({ ...values }));
  const save = vi.fn(async (entity: Partial<ClinicEntity>) => ({
    id: createdClinicId,
    description: null,
    phone: null,
    email: null,
    address: null,
    city: null,
    latitude: null,
    longitude: null,
    logo_url: null,
    deleted_at: null,
    ...entity,
    is_active: entity.is_active ?? true,
    created_at: entity.created_at ?? createdAt,
    updated_at: entity.updated_at ?? createdAt,
  }));
  const adminCreate = vi.fn((values: Partial<ClinicAdminEntity>) => ({
    ...values,
  }));
  const adminSave = vi.fn(
    async (
      entities: Partial<ClinicAdminEntity> | Partial<ClinicAdminEntity>[],
    ) => {
      if (Array.isArray(entities)) {
        return entities.map((entity) => ({ ...entity }));
      }

      return {
        ...entities,
        joined_at: entities.joined_at ?? createdAt,
      };
    },
  );
  const adminFind = vi.fn();
  const adminFindOne = vi.fn(
    async (options: {
      where?: { user_id?: string; clinic_id?: string };
    }) => {
      const where = options.where ?? {};
      return (
        adminRows.find(
          (row) =>
            (where.user_id === undefined || row.user_id === where.user_id) &&
            (where.clinic_id === undefined ||
              row.clinic_id === where.clinic_id),
        ) ?? null
      );
    },
  );
  const userFind = vi.fn();
  const userFindOne = vi.fn();
  const userSave = vi.fn(async (entity: Partial<UserEntity>) => entity);
  const roleFindOne = vi.fn();
  const softDelete = vi.fn(async (id: string) => {
    const row = rows.find((item) => item.id === id && item.deleted_at == null);
    if (!row) {
      return { affected: 0, raw: [], generatedMaps: [] };
    }
    row.deleted_at = new Date();
    return { affected: 1, raw: [], generatedMaps: [] };
  });
  const clinicServiceDelete = vi.fn();
  const clinicServiceSoftDelete = vi.fn();
  const appointmentDelete = vi.fn();
  const appointmentSoftDelete = vi.fn();
  const clinicAdminDelete = vi.fn(
    async (criteria: { user_id?: string; clinic_id?: string }) => {
      const index = adminRows.findIndex(
        (row) =>
          (criteria.user_id === undefined || row.user_id === criteria.user_id) &&
          (criteria.clinic_id === undefined ||
            row.clinic_id === criteria.clinic_id),
      );

      if (index === -1) {
        return { affected: 0, raw: [] };
      }

      adminRows.splice(index, 1);
      return { affected: 1, raw: [] };
    },
  );
  const clinicAdminSoftDelete = vi.fn();
  const clinicRepository = {
    createQueryBuilder,
    create,
    save,
    softDelete,
    manager: { transaction: vi.fn() },
  };
  const transactionManager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === ClinicEntity) {
        return clinicRepository;
      }
      if (entity === ClinicAdminEntity) {
        return {
          create: adminCreate,
          save: adminSave,
          find: adminFind,
          findOne: adminFindOne,
        };
      }
      if (entity === UserEntity) {
        return { find: userFind, findOne: userFindOne, save: userSave };
      }
      if (entity === RoleEntity) {
        return { findOne: roleFindOne };
      }
      throw new Error('Unexpected repository requested');
    }),
  };
  clinicRepository.manager.transaction.mockImplementation(
    async (callback: (manager: typeof transactionManager) => unknown) =>
      callback(transactionManager),
  );
  const dataSource = {
    transaction: vi.fn(
      async (callback: (manager: typeof transactionManager) => unknown) =>
        callback(transactionManager),
    ),
  };

  let app: INestApplication<App>;

  const tokenFor = (
    sub: string,
    role = RoleEnum.CUSTOMER,
    jti = `test-${sub}`,
  ) =>
    jwt.sign({
      sub,
      email: `${sub}@example.com`,
      name: sub,
      roles: [role],
      jti,
    });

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
      controllers: [ClinicsController],
      providers: [
        ClinicsService,
        ClinicsAuthReader,
        JwtStrategy,
        { provide: JwtService, useValue: jwt },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(ClinicEntity),
          useValue: clinicRepository,
        },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: {
            delete: clinicServiceDelete,
            softDelete: clinicServiceSoftDelete,
          },
        },
        {
          provide: getRepositoryToken(AppointmentEntity),
          useValue: {
            delete: appointmentDelete,
            softDelete: appointmentSoftDelete,
          },
        },
        {
          provide: getRepositoryToken(ClinicAdminEntity),
          useValue: {
            createQueryBuilder: adminCreateQueryBuilder,
            delete: clinicAdminDelete,
            softDelete: clinicAdminSoftDelete,
            findOne: adminFindOne,
          },
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: redisGet },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  beforeEach(() => {
    queries.length = 0;
    adminQueries.length = 0;
    createQueryBuilder.mockClear();
    adminCreateQueryBuilder.mockClear();
    create.mockClear();
    save.mockClear();
    softDelete.mockClear();
    clinicServiceDelete.mockClear();
    clinicServiceSoftDelete.mockClear();
    appointmentDelete.mockClear();
    appointmentSoftDelete.mockClear();
    clinicAdminDelete.mockClear();
    clinicAdminSoftDelete.mockClear();
    adminCreate.mockClear();
    adminSave.mockReset();
    adminFind.mockReset();
    adminFindOne.mockClear();
    userFind.mockReset();
    userFindOne.mockReset();
    userSave.mockClear();
    roleFindOne.mockReset();
    clinicRepository.manager.transaction.mockClear();
    dataSource.transaction.mockClear();
    transactionManager.getRepository.mockClear();
    adminFind.mockResolvedValue([]);
    userFind.mockResolvedValue([]);
    userFindOne.mockResolvedValue(null);
    roleFindOne.mockResolvedValue({
      id: 'role-clinic-admin',
      name: RoleEnum.CLINIC_ADMIN,
    });
    redisGet.mockReset();
    redisGet.mockResolvedValue(null);
    sunrise.deleted_at = undefined;
    riverside.deleted_at = undefined;
    closed.deleted_at = undefined;
    deleted.deleted_at = new Date('2024-04-01T00:00:00.000Z');
    adminRows.splice(0, adminRows.length, ...seededAdminRows);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  it('lets an anonymous caller list only active clinics and does not return 401', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics?page=1&limit=10')
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(sunrise), listed(riverside)],
          meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
        },
      });

    expect(queries).toEqual([
      expect.objectContaining({
        wheres: [
          { sql: 'clinic.is_active = :isActive', params: { isActive: true } },
          { sql: 'clinic.deleted_at IS NULL' },
        ],
        orderBy: { field: 'clinic.created_at', direction: 'DESC' },
        skip: 0,
        take: 10,
        withDeleted: false,
      }),
    ]);
    expect(listed(sunrise)).not.toHaveProperty('deleted_at');
    expect(listed(sunrise).latitude).toBe(10.75);
  });

  it('lets ADMIN see an inactive clinic while still hiding soft-deleted clinics', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics?page=1&limit=10')
      .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(sunrise), listed(closed), listed(riverside)],
          meta: { total: 3, page: 1, limit: 10, total_pages: 1 },
        },
      });

    expect(queries[0]?.wheres).toEqual([{ sql: 'clinic.deleted_at IS NULL' }]);
    expect(queries[0]?.wheres).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sql: 'clinic.is_active = :isActive' }),
      ]),
    );
  });

  it.each([RoleEnum.CUSTOMER, RoleEnum.CLINIC_ADMIN])(
    'keeps a %s token on active clinics only',
    async (role) => {
      await request(app.getHttpServer())
        .get('/api/clinics?page=1&limit=10')
        .auth(tokenFor('staff', role), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listed(sunrise), listed(riverside)],
            meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
          },
        });

      expect(queries.at(-1)?.wheres).toEqual([
        { sql: 'clinic.is_active = :isActive', params: { isActive: true } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
    },
  );

  it('treats a missing, invalid, or revoked token as anonymous', async () => {
    redisGet.mockImplementation(async (key: string) =>
      key === 'blacklist:jti:revoked-admin' ? '1' : null,
    );

    for (const authorization of [
      undefined,
      'not-a-jwt',
      tokenFor('admin', RoleEnum.ADMIN, 'revoked-admin'),
    ]) {
      const call = request(app.getHttpServer()).get(
        '/api/clinics?page=1&limit=1',
      );
      const response = authorization
        ? call.auth(authorization, { type: 'bearer' })
        : call;

      await response.expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(sunrise)],
          meta: { total: 2, page: 1, limit: 1, total_pages: 2 },
        },
      });
    }

    expect(queries).toHaveLength(3);
    expect(
      queries.every((query) =>
        query.wheres.some(
          (where) => where.sql === 'clinic.is_active = :isActive',
        ),
      ),
    ).toBe(true);
  });

  it('filters name and city with a partial case-insensitive match', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics?page=1&limit=10&name=RIVER')
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(riverside)],
          meta: { total: 1, page: 1, limit: 10, total_pages: 1 },
        },
      });

    await request(app.getHttpServer())
      .get('/api/clinics?page=1&limit=10&city=hue&sort_by=name&sort_order=ASC')
      .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(closed), listed(riverside)],
          meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
        },
      });

    expect(queries[0]?.wheres).toContainEqual({
      sql: 'clinic.name ILIKE :name',
      params: { name: '%RIVER%' },
    });
    expect(queries[1]).toMatchObject({
      wheres: expect.arrayContaining([
        { sql: 'clinic.city ILIKE :city', params: { city: '%hue%' } },
      ]),
      orderBy: { field: 'clinic.name', direction: 'ASC' },
    });
    expect(queries[1]?.wheres).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sql: 'clinic.is_active = :isActive' }),
      ]),
    );
  });

  it.each([
    ['en', 'page=0&limit=10', 'Pagination or sort parameters are invalid.'],
    ['vi', 'page=0&limit=10', 'Tham số phân trang hoặc sắp xếp không hợp lệ.'],
    [
      'en',
      'page=1&limit=10&sort_order=SIDEWAYS',
      'Pagination or sort parameters are invalid.',
    ],
    ['vi', 'page=1&limit=10&sort_by=email', 'Trường sắp xếp không hợp lệ'],
    ['en', 'page=1&limit=10&sort_by=is_active', 'Invalid sort field'],
  ])(
    'rejects invalid pagination or sort in %s (%s) before querying clinics',
    async (language, query, message) => {
      await request(app.getHttpServer())
        .get(`/api/clinics?${query}`)
        .set('Accept-Language', language)
        .expect(400, {
          statusCode: 400,
          message,
          error: 'Bad Request',
        });

      expect(createQueryBuilder).not.toHaveBeenCalled();
    },
  );

  it('returns an empty page and an empty filter match with items: []', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics?page=2&limit=10')
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [],
          meta: { total: 2, page: 2, limit: 10, total_pages: 1 },
        },
      });

    await request(app.getHttpServer())
      .get('/api/clinics?page=1&limit=10&name=zzzz')
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [],
          meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
        },
      });
  });

  it('returns every active clinic when limit is -1', async () => {
    await request(app.getHttpServer())
      .get('/api/clinics?page=4&limit=-1')
      .expect(200, {
        code: 200,
        message: 'Success',
        data: {
          items: [listed(sunrise), listed(riverside)],
          meta: { total: 2, page: 1, limit: -1, total_pages: 1 },
        },
      });

    expect(queries[0]?.skip).toBeUndefined();
    expect(queries[0]?.take).toBeUndefined();
  });

  it('documents the paginated envelope and a public 400 response', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    const operation = document.paths['/api/clinics']?.get;

    expect(operation?.security).toBeUndefined();
    expect(operation).toMatchObject({
      summary: 'Lấy danh sách phòng khám',
      responses: {
        '200': {
          description:
            'Danh sách phòng khám có phân trang. Danh sách có thể rỗng.',
        },
        '400': {
          description: 'Tham số phân trang hoặc sắp xếp không hợp lệ.',
        },
      },
    });
    expect(document.components?.schemas?.ClinicListResponseDto).toMatchObject({
      properties: {
        data: { $ref: '#/components/schemas/ClinicListDataDto' },
      },
    });
    expect(document.components?.schemas?.ClinicListDataDto).toMatchObject({
      properties: {
        items: {
          type: 'array',
          items: { $ref: '#/components/schemas/ClinicListItemDto' },
        },
        meta: { $ref: '#/components/schemas/ClinicListMetaDto' },
      },
    });
    expect(document.components?.schemas?.ClinicListItemDto).toMatchObject({
      required: Object.keys(listed(riverside)),
      properties: {
        description: {
          example:
            'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
        },
        address: { example: '18 Nguyen Hue, District 1' },
        latitude: { type: 'number', nullable: true, minimum: -90, maximum: 90 },
        longitude: {
          type: 'number',
          nullable: true,
          minimum: -180,
          maximum: 180,
        },
        is_active: { type: 'boolean' },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' },
      },
    });
  });

  describe('GET /api/clinics/:id', () => {
    const unknownId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });

    it('returns a visible active clinic to an anonymous caller', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}`)
        .expect(200, {
          code: 200,
          message: 'Success',
          data: listed(sunrise),
        });

      await request(app.getHttpServer())
        .get(`/api/clinics/${riverside.id}`)
        .expect(200, {
          code: 200,
          message: 'Success',
          data: listed(riverside),
        });

      expect(listed(sunrise)).not.toHaveProperty('deleted_at');
      expect(listed(sunrise).latitude).toBe(10.75);
      expect(listed(riverside).latitude).toBeNull();
      expect(listed(riverside).description).toBeNull();
      expect(queries).toEqual([
        expect.objectContaining({
          wheres: [
            { sql: 'clinic.id = :id', params: { id: sunrise.id } },
            {
              sql: 'clinic.is_active = :isActive',
              params: { isActive: true },
            },
            { sql: 'clinic.deleted_at IS NULL' },
          ],
          withDeleted: false,
        }),
        expect.objectContaining({
          wheres: [
            { sql: 'clinic.id = :id', params: { id: riverside.id } },
            {
              sql: 'clinic.is_active = :isActive',
              params: { isActive: true },
            },
            { sql: 'clinic.deleted_at IS NULL' },
          ],
          withDeleted: false,
        }),
      ]);
    });

    it('returns an inactive clinic to ADMIN', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${closed.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: listed(closed),
        });

      expect(queries[0]?.wheres).toEqual([
        { sql: 'clinic.id = :id', params: { id: closed.id } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
    });

    it.each([
      ['anonymous', undefined, undefined],
      ['CUSTOMER', 'customer', RoleEnum.CUSTOMER],
      ['CLINIC_ADMIN', 'staff', RoleEnum.CLINIC_ADMIN],
    ] as const)(
      'hides an inactive clinic from %s',
      async (_label, subject, role) => {
        const call = request(app.getHttpServer()).get(
          `/api/clinics/${closed.id}`,
        );
        const response =
          subject && role
            ? call.auth(tokenFor(subject, role), { type: 'bearer' })
            : call;

        await response.expect(404, notFound('Clinic not found.'));

        expect(queries.at(-1)?.wheres).toEqual([
          { sql: 'clinic.id = :id', params: { id: closed.id } },
          {
            sql: 'clinic.is_active = :isActive',
            params: { isActive: true },
          },
          { sql: 'clinic.deleted_at IS NULL' },
        ]);
      },
    );

    it.each([
      ['anonymous', undefined, undefined],
      ['ADMIN', 'admin', RoleEnum.ADMIN],
      ['CUSTOMER', 'customer', RoleEnum.CUSTOMER],
      ['CLINIC_ADMIN', 'staff', RoleEnum.CLINIC_ADMIN],
    ] as const)(
      'hides a soft-deleted clinic from %s',
      async (_label, subject, role) => {
        const call = request(app.getHttpServer()).get(
          `/api/clinics/${deleted.id}`,
        );
        const response =
          subject && role
            ? call.auth(tokenFor(subject, role), { type: 'bearer' })
            : call;

        await response.expect(404, notFound('Clinic not found.'));

        expect(queries.at(-1)?.wheres).toContainEqual({
          sql: 'clinic.deleted_at IS NULL',
        });
        if (role === RoleEnum.ADMIN) {
          expect(queries.at(-1)?.wheres).not.toEqual(
            expect.arrayContaining([
              expect.objectContaining({ sql: 'clinic.is_active = :isActive' }),
            ]),
          );
        }
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for an unknown clinic id',
      async (language, message) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/${unknownId}`)
          .set('Accept-Language', language)
          .expect(404, notFound(message));

        expect(createQueryBuilder).toHaveBeenCalledOnce();
      },
    );

    it.each([
      ['en', 'The clinic ID is invalid.'],
      ['vi', 'ID phòng khám không hợp lệ.'],
    ])(
      'rejects a non-UUID id in %s before querying clinics',
      async (language, message) => {
        await request(app.getHttpServer())
          .get('/api/clinics/not-a-uuid')
          .set('Accept-Language', language)
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('treats a missing, invalid, expired, or revoked token as anonymous', async () => {
      redisGet.mockImplementation(async (key: string) =>
        key === 'blacklist:jti:revoked-admin' ? '1' : null,
      );
      const expiredAdmin = jwt.sign({
        sub: 'admin',
        email: 'admin@example.com',
        name: 'admin',
        roles: [RoleEnum.ADMIN],
        jti: 'expired-admin',
        exp: Math.floor(Date.now() / 1000) - 60,
      });

      for (const authorization of [
        undefined,
        'not-a-jwt',
        expiredAdmin,
        tokenFor('admin', RoleEnum.ADMIN, 'revoked-admin'),
      ]) {
        const visible = request(app.getHttpServer()).get(
          `/api/clinics/${sunrise.id}`,
        );
        const visibleResponse = authorization
          ? visible.auth(authorization, { type: 'bearer' })
          : visible;

        await visibleResponse.expect(200, {
          code: 200,
          message: 'Success',
          data: listed(sunrise),
        });

        const hidden = request(app.getHttpServer()).get(
          `/api/clinics/${closed.id}`,
        );
        const hiddenResponse = authorization
          ? hidden.auth(authorization, { type: 'bearer' })
          : hidden;

        await hiddenResponse.expect(404, notFound('Clinic not found.'));
      }

      expect(queries).toHaveLength(8);
      expect(
        queries.every((query) =>
          query.wheres.some(
            (where) => where.sql === 'clinic.is_active = :isActive',
          ),
        ),
      ).toBe(true);
    });

    it('documents a public clinic object with 200, 400, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{id}']?.get;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toBeUndefined();
      expect(operation).toMatchObject({
        summary: 'Xem chi tiết phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'id',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': {
            description: 'Chi tiết phòng khám.',
          },
          '400': {
            description: 'ID phòng khám không hợp lệ.',
          },
          '404': {
            description: 'Không tìm thấy phòng khám.',
          },
        },
      });
      expect(
        document.components?.schemas?.ClinicDetailsResponseDto,
      ).toMatchObject({
        properties: {
          data: { $ref: '#/components/schemas/ClinicListItemDto' },
        },
      });
    });
  });

  function applyQuery(query: RecordedQuery, paginate: boolean) {
    let items = rows.filter(
      (item) => query.withDeleted || item.deleted_at == null,
    );

    for (const where of query.wheres) {
      if (where.sql === 'clinic.is_active = :isActive') {
        items = items.filter(
          (item) => item.is_active === where.params?.isActive,
        );
      } else if (where.sql === 'clinic.deleted_at IS NULL') {
        items = items.filter((item) => item.deleted_at == null);
      } else if (
        where.sql ===
        'EXISTS (SELECT 1 FROM clinic_admins ca WHERE ca.clinic_id = clinic.id AND ca.user_id = :userId)'
      ) {
        items = items.filter((item) =>
          adminRows.some(
            (row) =>
              row.clinic_id === item.id &&
              row.user_id === where.params?.userId,
          ),
        );
      } else if (where.sql === 'clinic.id = :id') {
        items = items.filter((item) => item.id === where.params?.id);
      } else if (where.sql === 'clinic.name ILIKE :name') {
        const needle = likeNeedle(where.params?.name);
        items = items.filter((item) =>
          item.name.toLowerCase().includes(needle),
        );
      } else if (where.sql === 'clinic.city ILIKE :city') {
        const needle = likeNeedle(where.params?.city);
        items = items.filter((item) =>
          (item.city ?? '').toLowerCase().includes(needle),
        );
      } else {
        throw new Error(`Unexpected clinic filter: ${where.sql}`);
      }
    }

    if (query.orderBy) {
      const field = query.orderBy.field.replace('clinic.', '') as
        'name' | 'city' | 'created_at';
      const direction = query.orderBy.direction === 'ASC' ? 1 : -1;
      items = [...items].sort(
        (left, right) => compareClinic(left, right, field) * direction,
      );
    }

    const total = items.length;
    if (
      paginate &&
      query.skip !== undefined &&
      query.take !== undefined &&
      query.take >= 0
    ) {
      items = items.slice(query.skip, query.skip + query.take);
    }

    return { items, total };
  }

  function applyAdminQuery(query: RecordedAdminQuery, paginate: boolean) {
    let items = adminRows.filter((item) => {
      if (item.user.deleted_at != null) {
        return false;
      }

      for (const where of query.wheres) {
        if (where.sql === 'clinic_admin.clinic_id = :clinicId') {
          if (item.clinic_id !== where.params?.clinicId) {
            return false;
          }
        } else if (where.sql !== 'user.deleted_at IS NULL') {
          throw new Error(`Unexpected clinic admin filter: ${where.sql}`);
        }
      }

      return true;
    });

    if (query.orderBy) {
      const direction = query.orderBy.direction === 'ASC' ? 1 : -1;
      items = [...items].sort(
        (left, right) =>
          (left.joined_at.getTime() - right.joined_at.getTime()) * direction,
      );
    }

    const total = items.length;
    if (
      paginate &&
      query.skip !== undefined &&
      query.take !== undefined &&
      query.take >= 0
    ) {
      items = items.slice(query.skip, query.skip + query.take);
    }

    return { items, total };
  }

  describe('POST /api/clinics', () => {
    const createdClinic = (
      overrides: Partial<ReturnType<typeof listed>> = {},
    ) => ({
      id: createdClinicId,
      name: 'Sunrise Pet Clinic',
      description: null,
      phone: null,
      email: null,
      address: null,
      city: null,
      latitude: null,
      longitude: null,
      logo_url: null,
      is_active: true,
      created_at: createdAt.toISOString(),
      updated_at: createdAt.toISOString(),
      ...overrides,
    });

    it('returns 201 and the clinic DTO for an ADMIN full body', async () => {
      const body = {
        name: 'Sunrise Pet Clinic',
        description: 'Full-service companion animal clinic',
        phone: '0901234567',
        email: 'hello@sunrisepet.example',
        address: '18 Nguyen Hue, District 1',
        city: 'Ho Chi Minh City',
        latitude: 10.75,
        longitude: 106.7,
        logo_url: 'https://placehold.co/256x256/png?text=Sunrise',
      };

      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send(body)
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic({
            description: body.description,
            phone: body.phone,
            email: body.email,
            address: body.address,
            city: body.city,
            latitude: 10.75,
            longitude: 106.7,
            logo_url: body.logo_url,
          }),
        });

      expect(save).toHaveBeenCalledOnce();
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        name: body.name,
        description: body.description,
        phone: body.phone,
        email: body.email,
        address: body.address,
        city: body.city,
        latitude: '10.75',
        longitude: '106.7',
        logo_url: body.logo_url,
      });
      expect(save.mock.calls[0]?.[0]).not.toHaveProperty('deleted_at');
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns 201 for a name-only body with null optionals and is_active true', async () => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ name: 'Sunrise Pet Clinic' })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic(),
        });

      expect(save.mock.calls[0]?.[0]).toMatchObject({
        name: 'Sunrise Pet Clinic',
        description: null,
        phone: null,
        email: null,
        address: null,
        city: null,
        latitude: null,
        longitude: null,
        logo_url: null,
      });
      expect(save.mock.calls[0]?.[0]).not.toHaveProperty('is_active');
    });

    it('persists is_active true when the body sends is_active false', async () => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ name: 'Sunrise Pet Clinic', is_active: false })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic(),
        });

      expect(save.mock.calls[0]?.[0]).not.toHaveProperty('is_active');
      expect(save.mock.calls[0]?.[0]?.is_active).not.toBe(false);
    });

    it('allows a body that omits email', async () => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({
          name: 'Sunrise Pet Clinic',
          city: 'Hue',
          phone: '0901234567',
        })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic({ city: 'Hue', phone: '0901234567' }),
        });
    });

    it.each([
      ['en', 'Clinic name must be a non-empty string.'],
      ['vi', 'Tên phòng khám phải là chuỗi không rỗng.'],
    ])(
      'rejects a missing name in %s and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({})
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic email is invalid.'],
      ['vi', 'Email phòng khám không hợp lệ.'],
    ])(
      'rejects an invalid email in %s and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ name: 'Sunrise Pet Clinic', email: 'not-an-email' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['latitude', 90.1, 'en', 'Clinic latitude must be between -90 and 90.'],
      [
        'latitude',
        90.1,
        'vi',
        'Vĩ độ phòng khám phải nằm trong khoảng -90 đến 90.',
      ],
      ['latitude', -90.1, 'en', 'Clinic latitude must be between -90 and 90.'],
      [
        'latitude',
        -90.1,
        'vi',
        'Vĩ độ phòng khám phải nằm trong khoảng -90 đến 90.',
      ],
      [
        'longitude',
        180.1,
        'en',
        'Clinic longitude must be between -180 and 180.',
      ],
      [
        'longitude',
        180.1,
        'vi',
        'Kinh độ phòng khám phải nằm trong khoảng -180 đến 180.',
      ],
      [
        'longitude',
        -180.1,
        'en',
        'Clinic longitude must be between -180 and 180.',
      ],
      [
        'longitude',
        -180.1,
        'vi',
        'Kinh độ phòng khám phải nằm trong khoảng -180 đến 180.',
      ],
    ])(
      'rejects out-of-range %s %s in %s and does not save',
      async (field, value, language, message) => {
        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ name: 'Sunrise Pet Clinic', [field]: value })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      [90, -180],
      [-90, 180],
    ])('accepts boundary coordinates %s, %s', async (latitude, longitude) => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ name: 'Sunrise Pet Clinic', latitude, longitude })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic({ latitude, longitude }),
        });

      expect(save.mock.calls[0]?.[0]).toMatchObject({
        latitude: String(latitude),
        longitude: String(longitude),
      });
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .set('Accept-Language', language)
        .send({ name: 'Sunrise Pet Clinic' })
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        'Only accounts with the ADMIN role can create a clinic.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được tạo phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        'Only accounts with the ADMIN role can create a clinic.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được tạo phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not save',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .send({ name: 'Sunrise Pet Clinic' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(save).not.toHaveBeenCalled();
      },
    );

    it('creates a clinic without administrators when the list is empty', async () => {
      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ name: 'Sunrise Pet Clinic', clinic_admin_ids: [] })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic(),
        });

      expect(save).toHaveBeenCalledOnce();
      expect(userFind).not.toHaveBeenCalled();
      expect(adminSave).not.toHaveBeenCalled();
    });

    it('creates a clinic and assigns multiple clinic administrators', async () => {
      const firstAdminId = '11111111-1111-4111-8111-111111111111';
      const secondAdminId = '22222222-2222-4222-8222-222222222222';
      userFind.mockResolvedValue([
        { id: firstAdminId, roles: [{ name: RoleEnum.CLINIC_ADMIN }] },
        { id: secondAdminId, roles: [{ name: RoleEnum.CLINIC_ADMIN }] },
      ]);

      await request(app.getHttpServer())
        .post('/api/clinics')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({
          name: 'Sunrise Pet Clinic',
          clinic_admin_ids: [firstAdminId, secondAdminId],
        })
        .expect(201, {
          code: 201,
          message: 'Success',
          data: createdClinic(),
        });

      expect(clinicRepository.manager.transaction).toHaveBeenCalledOnce();
      expect(save).toHaveBeenCalledOnce();
      expect(adminSave).toHaveBeenCalledWith([
        { user_id: firstAdminId, clinic_id: createdClinicId },
        { user_id: secondAdminId, clinic_id: createdClinicId },
      ]);
    });

    it.each([
      ['en', 'One or more clinic administrators were not found.'],
      ['vi', 'Không tìm thấy một hoặc nhiều quản trị viên phòng khám.'],
    ])(
      'rejects a missing administrator in %s and does not save the clinic',
      async (language, message) => {
        const adminId = '11111111-1111-4111-8111-111111111111';
        userFind.mockResolvedValue([]);

        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({
            name: 'Sunrise Pet Clinic',
            clinic_admin_ids: [adminId],
          })
          .expect(404, {
            statusCode: 404,
            message,
            error: 'Not Found',
          });

        expect(save).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Every clinic administrator must have the CLINIC_ADMIN role.'],
      ['vi', 'Tất cả quản trị viên phòng khám phải có vai trò CLINIC_ADMIN.'],
    ])(
      'rejects an administrator without the CLINIC_ADMIN role in %s and does not save',
      async (language, message) => {
        const adminId = '11111111-1111-4111-8111-111111111111';
        userFind.mockResolvedValue([
          { id: adminId, roles: [{ name: RoleEnum.CUSTOMER }] },
        ]);

        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({
            name: 'Sunrise Pet Clinic',
            clinic_admin_ids: [adminId],
          })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'en',
        'One or more clinic administrators are already assigned to another clinic.',
      ],
      [
        'vi',
        'Một hoặc nhiều quản trị viên phòng khám đã được gán cho phòng khám khác.',
      ],
    ])(
      'rejects an administrator already assigned to another clinic in %s and does not save',
      async (language, message) => {
        const adminId = '11111111-1111-4111-8111-111111111111';
        userFind.mockResolvedValue([
          { id: adminId, roles: [{ name: RoleEnum.CLINIC_ADMIN }] },
        ]);
        adminFind.mockResolvedValue([
          { user_id: adminId, clinic_id: sunrise.id },
        ]);

        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({
            name: 'Sunrise Pet Clinic',
            clinic_admin_ids: [adminId],
          })
          .expect(409, {
            statusCode: 409,
            message,
            error: 'Conflict',
          });

        expect(save).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Duplicate clinic administrator IDs are not allowed.'],
      ['vi', 'Danh sách ID quản trị viên phòng khám không được trùng lặp.'],
    ])(
      'rejects duplicate administrator IDs in %s before the transaction',
      async (language, message) => {
        const adminId = '11111111-1111-4111-8111-111111111111';

        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({
            name: 'Sunrise Pet Clinic',
            clinic_admin_ids: [adminId, adminId],
          })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(clinicRepository.manager.transaction).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'en',
        'Clinic administrator IDs must be an array of valid UUIDs.',
      ],
      [
        'vi',
        'Danh sách ID quản trị viên phòng khám phải là mảng các UUID hợp lệ.',
      ],
    ])(
      'rejects invalid administrator IDs in %s before saving',
      async (language, message) => {
        await request(app.getHttpServer())
          .post('/api/clinics')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({
            name: 'Sunrise Pet Clinic',
            clinic_admin_ids: ['not-a-uuid'],
          })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(clinicRepository.manager.transaction).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
      },
    );

    it('documents ADMIN create with 201, 400, 401, and 403', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics']?.post;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Tạo phòng khám',
        responses: {
          '201': { description: 'Phòng khám đã được tạo.' },
          '400': { description: 'Dữ liệu phòng khám không hợp lệ.' },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description: 'Chỉ tài khoản có vai trò ADMIN được tạo phòng khám.',
          },
        },
      });
      expect(operation?.responses?.['201']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ClinicDetailsResponseDto' },
          },
        },
      });
      const createSchema = document.components?.schemas?.CreateClinicDto;
      expect(createSchema && 'properties' in createSchema).toBe(true);
      if (createSchema && 'properties' in createSchema) {
        expect(createSchema.properties).toMatchObject({
          description: {
            example:
              'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
          },
          address: { example: '18 Nguyen Hue, District 1' },
          latitude: { minimum: -90, maximum: 90 },
          longitude: { minimum: -180, maximum: 180 },
        });
      }
    });
  });

  describe('PATCH /api/clinics/:id', () => {
    const unknownId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });

    it('lets ADMIN update one field and keeps omitted fields', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ city: 'Da Nang' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(sunrise), city: 'Da Nang' },
        });

      expect(save).toHaveBeenCalledOnce();
      expect(create).not.toHaveBeenCalled();
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        id: sunrise.id,
        name: sunrise.name,
        description: sunrise.description,
        phone: sunrise.phone,
        email: sunrise.email,
        address: sunrise.address,
        city: 'Da Nang',
        latitude: sunrise.latitude,
        longitude: sunrise.longitude,
        logo_url: sunrise.logo_url,
        is_active: true,
      });
      expect(queries[0]?.wheres).toEqual([
        { sql: 'clinic.id = :id', params: { id: sunrise.id } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
      expect(queries[0]?.withDeleted).toBe(false);
      expect(sunrise.city).toBe('Ho Chi Minh City');
    });

    it('updates an inactive clinic and ignores a sent is_active flag', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${closed.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ phone: '0909999999', is_active: true })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(closed), phone: '0909999999' },
        });

      expect(save).toHaveBeenCalledOnce();
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        id: closed.id,
        name: closed.name,
        phone: '0909999999',
        is_active: false,
      });
      expect(save.mock.calls[0]?.[0]).not.toHaveProperty('is_active', true);
      expect(queries[0]?.wheres).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ sql: 'clinic.is_active = :isActive' }),
        ]),
      );
      expect(closed.is_active).toBe(false);
      expect(closed.phone).toBeNull();
    });

    it.each([
      ['en', 'Clinic email is invalid.'],
      ['vi', 'Email phòng khám không hợp lệ.'],
    ])(
      'rejects an invalid email in %s and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ email: 'not-an-email' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['latitude', 90.1, 'en', 'Clinic latitude must be between -90 and 90.'],
      [
        'latitude',
        90.1,
        'vi',
        'Vĩ độ phòng khám phải nằm trong khoảng -90 đến 90.',
      ],
      ['latitude', -90.1, 'en', 'Clinic latitude must be between -90 and 90.'],
      [
        'latitude',
        -90.1,
        'vi',
        'Vĩ độ phòng khám phải nằm trong khoảng -90 đến 90.',
      ],
      [
        'longitude',
        180.1,
        'en',
        'Clinic longitude must be between -180 and 180.',
      ],
      [
        'longitude',
        180.1,
        'vi',
        'Kinh độ phòng khám phải nằm trong khoảng -180 đến 180.',
      ],
      [
        'longitude',
        -180.1,
        'en',
        'Clinic longitude must be between -180 and 180.',
      ],
      [
        'longitude',
        -180.1,
        'vi',
        'Kinh độ phòng khám phải nằm trong khoảng -180 đến 180.',
      ],
    ])(
      'rejects out-of-range %s %s in %s and does not save',
      async (field, value, language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ [field]: value })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      [90, -180],
      [-90, 180],
    ])('accepts boundary coordinates %s, %s', async (latitude, longitude) => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ latitude, longitude })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(sunrise), latitude, longitude },
        });

      expect(save.mock.calls[0]?.[0]).toMatchObject({
        latitude: String(latitude),
        longitude: String(longitude),
        is_active: true,
      });
    });

    it.each([
      ['en', 'The clinic ID is invalid.'],
      ['vi', 'ID phòng khám không hợp lệ.'],
    ])(
      'rejects a non-UUID id in %s before querying clinics',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch('/api/clinics/not-a-uuid')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${unknownId}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ city: 'Hue' })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${deleted.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ name: 'Restored Clinic' })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
        expect(queries.at(-1)?.withDeleted).toBe(false);
        expect(queries.at(-1)?.wheres).toEqual([
          { sql: 'clinic.id = :id', params: { id: deleted.id } },
          { sql: 'clinic.deleted_at IS NULL' },
        ]);
        expect(deleted.name).toBe('Deleted Clinic');
      },
    );

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}`)
        .set('Accept-Language', language)
        .send({ city: 'Da Nang' })
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(save).not.toHaveBeenCalled();
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        'en',
        'Only accounts with the ADMIN role can update a clinic.',
      ],
      [
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được cập nhật phòng khám.',
      ],
    ])(
      'rejects CUSTOMER in %s and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', RoleEnum.CUSTOMER), { type: 'bearer' })
          .send({ city: 'Da Nang' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('lets CLINIC_ADMIN update the assigned clinic and keeps omitted fields', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .send({ city: 'Da Nang' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(sunrise), city: 'Da Nang' },
        });

      expect(adminFindOne).toHaveBeenCalledWith({
        where: { user_id: sunriseAdmin.user_id, clinic_id: sunrise.id },
      });
      expect(save).toHaveBeenCalledOnce();
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        id: sunrise.id,
        name: sunrise.name,
        description: sunrise.description,
        phone: sunrise.phone,
        email: sunrise.email,
        address: sunrise.address,
        city: 'Da Nang',
        latitude: sunrise.latitude,
        longitude: sunrise.longitude,
        logo_url: sunrise.logo_url,
        is_active: true,
      });
      expect(sunrise.city).toBe('Ho Chi Minh City');
    });

    it.each([
      ['en', 'You can only update a clinic assigned to you.'],
      ['vi', 'Bạn chỉ được cập nhật phòng khám đã được phân công cho bạn.'],
    ])(
      'rejects CLINIC_ADMIN updating a different clinic in %s and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor(closedAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          })
          .send({ city: 'Da Nang' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(adminFindOne).toHaveBeenCalledWith({
          where: { user_id: closedAdmin.user_id, clinic_id: sunrise.id },
        });
        expect(save).not.toHaveBeenCalled();
        expect(sunrise.city).toBe('Ho Chi Minh City');
      },
    );

    it('ignores a sent is_active flag when CLINIC_ADMIN updates the assigned clinic', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .send({ phone: '0909999999', is_active: false })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(sunrise), phone: '0909999999' },
        });

      expect(save).toHaveBeenCalledOnce();
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        id: sunrise.id,
        phone: '0909999999',
        is_active: true,
      });
      expect(save.mock.calls[0]?.[0]).not.toHaveProperty('is_active', false);
      expect(sunrise.is_active).toBe(true);
      expect(sunrise.phone).toBe('0901234567');
    });

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when CLINIC_ADMIN updates a missing clinic',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${unknownId}`)
          .set('Accept-Language', language)
          .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          })
          .send({ city: 'Hue' })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
        expect(adminFindOne).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when CLINIC_ADMIN updates a soft-deleted clinic',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${deleted.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          })
          .send({ name: 'Restored Clinic' })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
        expect(adminFindOne).not.toHaveBeenCalled();
        expect(deleted.name).toBe('Deleted Clinic');
      },
    );

    it('documents ADMIN and assigned CLINIC_ADMIN update with 200, 400, 401, 403, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{id}']?.patch;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation?.description).toContain(
        'CLINIC_ADMIN chỉ cập nhật được phòng khám được phân công',
      );
      expect(operation).toMatchObject({
        summary: 'Cập nhật phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'id',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': { description: 'Phòng khám đã được cập nhật.' },
          '400': { description: 'ID hoặc dữ liệu phòng khám không hợp lệ.' },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description:
              'Chỉ ADMIN hoặc CLINIC_ADMIN được phân công mới được cập nhật phòng khám.',
          },
          '404': { description: 'Không tìm thấy phòng khám.' },
        },
      });
      expect(operation?.responses?.['200']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ClinicDetailsResponseDto' },
          },
        },
      });
      const updateSchema = document.components?.schemas?.UpdateClinicDto;
      expect(updateSchema && 'properties' in updateSchema).toBe(true);
      if (updateSchema && 'properties' in updateSchema) {
        expect(updateSchema.properties).not.toHaveProperty('is_active');
        expect(updateSchema.properties).toMatchObject({
          description: {
            example:
              'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
          },
          address: { example: '18 Nguyen Hue, District 1' },
          latitude: { minimum: -90, maximum: 90 },
          longitude: { minimum: -180, maximum: 180 },
        });
      }
    });
  });

  describe('PATCH /api/clinics/:id/status', () => {
    const unknownId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });
    const invalidStatus = (language: string) =>
      language === 'vi'
        ? 'Trạng thái hoạt động của phòng khám phải là boolean.'
        : 'Clinic is_active must be a boolean.';

    it('lets ADMIN deactivate a clinic and leaves every other field unchanged', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}/status`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({
          is_active: false,
          name: 'Renamed Clinic',
          city: 'Da Nang',
        })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(sunrise), is_active: false },
        });

      expect(save).toHaveBeenCalledOnce();
      expect(create).not.toHaveBeenCalled();
      expect(save.mock.calls[0]?.[0]).toEqual(
        Object.assign({}, sunrise, { is_active: false }),
      );
      expect(queries[0]?.wheres).toEqual([
        { sql: 'clinic.id = :id', params: { id: sunrise.id } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
      expect(queries[0]?.withDeleted).toBe(false);
      expect(sunrise.is_active).toBe(true);
      expect(sunrise.name).toBe('Sunrise Pet Clinic');
      expect(sunrise.city).toBe('Ho Chi Minh City');
    });

    it('lets ADMIN activate an inactive clinic', async () => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${closed.id}/status`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ is_active: true })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...listed(closed), is_active: true },
        });

      expect(save).toHaveBeenCalledOnce();
      expect(save.mock.calls[0]?.[0]).toEqual(
        Object.assign({}, closed, { is_active: true }),
      );
      expect(queries[0]?.wheres).toEqual([
        { sql: 'clinic.id = :id', params: { id: closed.id } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
      expect(queries[0]?.wheres).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ sql: 'clinic.is_active = :isActive' }),
        ]),
      );
      expect(closed.is_active).toBe(false);
    });

    it.each([
      [{}, 'en'],
      [{}, 'vi'],
      [{ is_active: 'false' }, 'en'],
      [{ is_active: 'false' }, 'vi'],
      [{ is_active: 1 }, 'en'],
      [{ is_active: null }, 'vi'],
    ])(
      'rejects invalid is_active %j in %s and does not save',
      async (body, language) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}/status`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send(body)
          .expect(400, {
            statusCode: 400,
            message: invalidStatus(language),
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'The clinic ID is invalid.'],
      ['vi', 'ID phòng khám không hợp lệ.'],
    ])(
      'rejects a non-UUID id in %s before querying clinics',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch('/api/clinics/not-a-uuid/status')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ is_active: false })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${unknownId}/status`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ is_active: false })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${deleted.id}/status`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ is_active: false })
          .expect(404, notFound(message));

        expect(save).not.toHaveBeenCalled();
        expect(queries.at(-1)?.withDeleted).toBe(false);
        expect(queries.at(-1)?.wheres).toEqual([
          { sql: 'clinic.id = :id', params: { id: deleted.id } },
          { sql: 'clinic.deleted_at IS NULL' },
        ]);
        expect(deleted.name).toBe('Deleted Clinic');
        expect(deleted.is_active).toBe(true);
      },
    );

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .patch(`/api/clinics/${sunrise.id}/status`)
        .set('Accept-Language', language)
        .send({ is_active: false })
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(save).not.toHaveBeenCalled();
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        "Only accounts with the ADMIN role can change a clinic's status.",
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được đổi trạng thái phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        "Only accounts with the ADMIN role can change a clinic's status.",
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được đổi trạng thái phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not save',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .patch(`/api/clinics/${sunrise.id}/status`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .send({ is_active: false })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(save).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('documents ADMIN status with 200, 400, 401, 403, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{id}/status']?.patch;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Đổi trạng thái phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'id',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': { description: 'Trạng thái phòng khám đã được cập nhật.' },
          '400': {
            description: 'ID hoặc trạng thái phòng khám không hợp lệ.',
          },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description:
              'Chỉ tài khoản có vai trò ADMIN được đổi trạng thái phòng khám.',
          },
          '404': { description: 'Không tìm thấy phòng khám.' },
        },
      });
      expect(operation?.responses?.['200']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ClinicDetailsResponseDto' },
          },
        },
      });
      const statusSchema = document.components?.schemas?.UpdateClinicStatusDto;
      expect(statusSchema && 'properties' in statusSchema).toBe(true);
      if (statusSchema && 'properties' in statusSchema) {
        expect(statusSchema.required).toEqual(['is_active']);
        expect(statusSchema.properties).toEqual({
          is_active: { type: 'boolean', example: false },
        });
      }
    });
  });

  describe('DELETE /api/clinics/:id', () => {
    const unknownId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });
    const relatedDeletes = () => {
      expect(clinicServiceDelete).not.toHaveBeenCalled();
      expect(clinicServiceSoftDelete).not.toHaveBeenCalled();
      expect(appointmentDelete).not.toHaveBeenCalled();
      expect(appointmentSoftDelete).not.toHaveBeenCalled();
      expect(clinicAdminDelete).not.toHaveBeenCalled();
      expect(clinicAdminSoftDelete).not.toHaveBeenCalled();
      expect(adminSave).not.toHaveBeenCalled();
      expect(clinicRepository.manager.transaction).not.toHaveBeenCalled();
    };

    it('lets ADMIN soft-delete a clinic and returns 200 with data null', async () => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, { code: 200, message: 'Success', data: null });

      expect(softDelete).toHaveBeenCalledOnce();
      expect(softDelete).toHaveBeenCalledWith(sunrise.id);
      expect(save).not.toHaveBeenCalled();
      relatedDeletes();
    });

    it('hides a deleted clinic from GET list and GET detail', async () => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, { code: 200, message: 'Success', data: null });

      await request(app.getHttpServer())
        .get('/api/clinics?page=1&limit=10')
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listed(closed), listed(riverside)],
            meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
          },
        });

      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(404, notFound('Clinic not found.'));
    });

    it('returns 404 when the same clinic is deleted a second time', async () => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, { code: 200, message: 'Success', data: null });

      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(404, notFound('Clinic not found.'));

      expect(softDelete).toHaveBeenCalledOnce();
    });

    it.each([
      ['en', 'The clinic ID is invalid.'],
      ['vi', 'ID phòng khám không hợp lệ.'],
    ])(
      'rejects a non-UUID id in %s before deleting',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete('/api/clinics/not-a-uuid')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(softDelete).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${unknownId}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(softDelete).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic and does not delete again',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${deleted.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(softDelete).not.toHaveBeenCalled();
        expect(queries.at(-1)?.withDeleted).toBe(false);
        expect(queries.at(-1)?.wheres).toEqual([
          { sql: 'clinic.id = :id', params: { id: deleted.id } },
          { sql: 'clinic.deleted_at IS NULL' },
        ]);
      },
    );

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}`)
        .set('Accept-Language', language)
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(softDelete).not.toHaveBeenCalled();
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        'Only accounts with the ADMIN role can delete a clinic.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được xóa phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        'Only accounts with the ADMIN role can delete a clinic.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được xóa phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not delete',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${sunrise.id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(softDelete).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
        relatedDeletes();
      },
    );

    it('documents ADMIN delete with 200, 400, 401, 403, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{id}']?.delete;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Xóa mềm phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'id',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': { description: 'Phòng khám đã được xóa.' },
          '400': { description: 'ID phòng khám không hợp lệ.' },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description: 'Chỉ tài khoản có vai trò ADMIN được xóa phòng khám.',
          },
          '404': { description: 'Không tìm thấy phòng khám.' },
        },
      });
    });
  });

  describe('GET /api/clinics/assigned', () => {
    const path = '/api/clinics/assigned?page=1&limit=10';

    it('returns only the assigned clinics, including an inactive one', async () => {
      adminRows.push(
        clinicAdmin({
          user_id: sunriseAdmin.user_id,
          clinic_id: closed.id,
          joined_at: '2024-03-03T00:00:00.000Z',
          email: sunriseAdmin.user.email,
          full_name: sunriseAdmin.user.full_name,
          phone: null,
          avatar_url: null,
        }),
      );

      await request(app.getHttpServer())
        .get(path)
        .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listed(sunrise), listed(closed)],
            meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
          },
        });
    });

    it('does not return a soft-deleted assigned clinic', async () => {
      sunrise.deleted_at = new Date();

      const response = await request(app.getHttpServer())
        .get(path)
        .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200);

      expect(response.body.data.items).toEqual([]);
    });

    it('returns an empty page when the caller has no assignment', async () => {
      const response = await request(app.getHttpServer())
        .get(path)
        .auth(tokenFor('unassigned', RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200);

      expect(response.body.data).toEqual({
        items: [],
        meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
      });
    });

    it('ignores a user_id sent in the query', async () => {
      const response = await request(app.getHttpServer())
        .get(`${path}&user_id=${closedAdmin.user_id}`)
        .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
          type: 'bearer',
        })
        .expect(200);

      expect(response.body.data.items).toEqual([listed(sunrise)]);
    });

    it.each(['page=0&limit=10', 'page=1&limit=10&sort_by=phone'])(
      'rejects an invalid query: %s',
      async (query) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/assigned?${query}`)
          .auth(tokenFor(sunriseAdmin.user_id, RoleEnum.CLINIC_ADMIN), {
            type: 'bearer',
          })
          .expect(400);
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('rejects a missing token', async () => {
      await request(app.getHttpServer()).get(path).expect(401);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.ADMIN,
        'en',
        'Only accounts with the CLINIC_ADMIN role can list their assigned clinics.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò CLINIC_ADMIN được xem danh sách phòng khám được phân công.',
      ],
    ])('rejects %s in %s', async (role, language, message) => {
      await request(app.getHttpServer())
        .get(path)
        .set('Accept-Language', language)
        .auth(tokenFor('staff', role), { type: 'bearer' })
        .expect(403, { statusCode: 403, message, error: 'Forbidden' });
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it('documents the CLINIC_ADMIN list with 200, 400, 401, and 403', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/assigned']?.get;

      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(Object.keys(operation?.responses ?? {})).toEqual([
        '200',
        '400',
        '401',
        '403',
      ]);
    });
  });

  describe('GET /api/clinics/:clinicId/admins', () => {
    const unknownId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });

    it('lets ADMIN list clinic admins with safe user fields and pagination', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}/admins?page=1&limit=10`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listedAdmin(sunriseAdminLater), listedAdmin(sunriseAdmin)],
            meta: { total: 2, page: 1, limit: 10, total_pages: 1 },
          },
        });

      expect(adminCreateQueryBuilder).toHaveBeenCalledOnce();
      expect(adminQueries[0]?.joins).toEqual(['clinic_admin.user:user']);
      expect(adminQueries[0]?.wheres).toEqual([
        {
          sql: 'clinic_admin.clinic_id = :clinicId',
          params: { clinicId: sunrise.id },
        },
        { sql: 'user.deleted_at IS NULL' },
      ]);
      expect(adminQueries[0]?.orderBy).toEqual({
        field: 'clinic_admin.joined_at',
        direction: 'DESC',
      });
      expect(listedAdmin(sunriseAdmin)).not.toHaveProperty('password_hash');
      expect(JSON.stringify(listedAdmin(sunriseAdmin))).not.toContain(
        'password_hash',
      );
    });

    it('returns the second page of clinic admins', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}/admins?page=2&limit=1`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listedAdmin(sunriseAdmin)],
            meta: { total: 2, page: 2, limit: 1, total_pages: 2 },
          },
        });
    });

    it('returns 200 with items: [] when the clinic has no admins', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${riverside.id}/admins?page=1&limit=10`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [],
            meta: { total: 0, page: 1, limit: 10, total_pages: 0 },
          },
        });
    });

    it('lets ADMIN list admins of an inactive clinic', async () => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${closed.id}/admins?page=1&limit=10`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listedAdmin(closedAdmin)],
            meta: { total: 1, page: 1, limit: 10, total_pages: 1 },
          },
        });

      expect(queries.at(-1)?.wheres).toEqual([
        { sql: 'clinic.id = :id', params: { id: closed.id } },
        { sql: 'clinic.deleted_at IS NULL' },
      ]);
    });

    it.each([
      ['en', 'The clinic ID is invalid.'],
      ['vi', 'ID phòng khám không hợp lệ.'],
    ])(
      'rejects a non-UUID clinic id in %s before listing admins',
      async (language, message) => {
        await request(app.getHttpServer())
          .get('/api/clinics/not-a-uuid/admins?page=1&limit=10')
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'page=0&limit=10', 'Pagination or sort parameters are invalid.'],
      ['vi', 'page=0&limit=10', 'Tham số phân trang hoặc sắp xếp không hợp lệ.'],
      ['en', 'page=1&limit=10&sort_by=email', 'Invalid sort field'],
      ['vi', 'page=1&limit=10&sort_by=email', 'Trường sắp xếp không hợp lệ'],
    ])(
      'rejects invalid pagination or sort in %s (%s) before listing admins',
      async (language, query, message) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/${sunrise.id}/admins?${query}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
        if (query.includes('page=0')) {
          expect(createQueryBuilder).not.toHaveBeenCalled();
        }
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing',
      async (language, message) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/${unknownId}/admins?page=1&limit=10`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic',
      async (language, message) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/${deleted.id}/admins?page=1&limit=10`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
        expect(queries.at(-1)?.wheres).toEqual([
          { sql: 'clinic.id = :id', params: { id: deleted.id } },
          { sql: 'clinic.deleted_at IS NULL' },
        ]);
      },
    );

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}/admins?page=1&limit=10`)
        .set('Accept-Language', language)
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        'Only accounts with the ADMIN role can list clinic administrators.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được xem danh sách quản trị viên phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        'Only accounts with the ADMIN role can list clinic administrators.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được xem danh sách quản trị viên phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not list admins',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .get(`/api/clinics/${sunrise.id}/admins?page=1&limit=10`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(adminCreateQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('documents ADMIN clinic admin list with 200, 400, 401, 403, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{clinicId}/admins']?.get;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Lấy danh sách quản trị viên phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'clinicId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': {
            description:
              'Danh sách quản trị viên phòng khám có phân trang. Danh sách có thể rỗng.',
          },
          '400': {
            description: 'ID phòng khám hoặc tham số phân trang không hợp lệ.',
          },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description:
              'Chỉ tài khoản có vai trò ADMIN được xem danh sách quản trị viên phòng khám.',
          },
          '404': { description: 'Không tìm thấy phòng khám.' },
        },
      });
      expect(operation?.responses?.['200']).toMatchObject({
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/ClinicAdminListResponseDto',
            },
          },
        },
      });
    });
  });

  describe('POST /api/clinics/:clinicId/admins', () => {
    const unknownClinicId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const unknownUserId = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    const newAdminId = 'd4e5f6a7-b8c9-4012-8def-012345678901';
    const newAdmin = {
      id: newAdminId,
      email: 'hoa.admin@example.com',
      full_name: 'Hoa Le',
      phone: '0903333333',
      avatar_url: null,
      password_hash: 'secret-hash-must-not-leak',
      roles: [{ name: RoleEnum.CUSTOMER }],
    };
    const existingClinicAdmin = {
      id: newAdminId,
      email: 'hoa.admin@example.com',
      full_name: 'Hoa Le',
      phone: '0903333333',
      avatar_url: null,
      password_hash: 'secret-hash-must-not-leak',
      roles: [{ name: RoleEnum.CLINIC_ADMIN }],
    };
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });
    const assignedAdmin = (joinedAt: string) => ({
      user_id: newAdminId,
      clinic_id: riverside.id,
      joined_at: joinedAt,
      email: newAdmin.email,
      full_name: newAdmin.full_name,
      phone: newAdmin.phone,
      avatar_url: newAdmin.avatar_url,
    });

    it('lets ADMIN assign a clinic administrator and returns 201 without password_hash', async () => {
      userFindOne.mockResolvedValue(existingClinicAdmin);

      const response = await request(app.getHttpServer())
        .post(`/api/clinics/${riverside.id}/admins`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ user_id: newAdminId })
        .expect(201);

      const joinedAt = (response.body as { data: { joined_at: string } }).data
        .joined_at;

      expect(response.body).toEqual({
        code: 201,
        message: 'Success',
        data: assignedAdmin(joinedAt),
      });
      expect(JSON.stringify(response.body)).not.toContain('password_hash');
      expect(dataSource.transaction).toHaveBeenCalledOnce();
      expect(transactionManager.getRepository).toHaveBeenCalledWith(UserEntity);
      expect(transactionManager.getRepository).toHaveBeenCalledWith(
        ClinicAdminEntity,
      );
      expect(userSave).not.toHaveBeenCalled();
      expect(adminSave).toHaveBeenCalledOnce();
      expect(adminSave.mock.calls[0]?.[0]).toMatchObject({
        user_id: newAdminId,
        clinic_id: riverside.id,
      });
      expect(adminSave.mock.calls[0]?.[0]).toHaveProperty('joined_at');
    });

    it('adds the CLINIC_ADMIN role inside the transaction when the user does not have it', async () => {
      userFindOne.mockResolvedValue({ ...newAdmin });

      await request(app.getHttpServer())
        .post(`/api/clinics/${riverside.id}/admins`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .send({ user_id: newAdminId })
        .expect(201);

      expect(dataSource.transaction).toHaveBeenCalledOnce();
      expect(transactionManager.getRepository).toHaveBeenCalledWith(UserEntity);
      expect(transactionManager.getRepository).toHaveBeenCalledWith(RoleEntity);
      expect(transactionManager.getRepository).toHaveBeenCalledWith(
        ClinicAdminEntity,
      );
      expect(userSave).toHaveBeenCalledOnce();
      expect(userSave.mock.calls[0]?.[0]?.roles).toEqual([
        { name: RoleEnum.CUSTOMER },
        { id: 'role-clinic-admin', name: RoleEnum.CLINIC_ADMIN },
      ]);
      expect(adminSave).toHaveBeenCalledOnce();
    });

    it.each([
      ['en', 'User not found'],
      ['vi', 'Không tìm thấy người dùng'],
    ])(
      'returns 404 in %s when the user is missing and does not save',
      async (language, message) => {
        userFindOne.mockResolvedValue(null);

        await request(app.getHttpServer())
          .post(`/api/clinics/${riverside.id}/admins`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ user_id: unknownUserId })
          .expect(404, notFound(message));

        expect(adminSave).not.toHaveBeenCalled();
        expect(userSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${unknownClinicId}/admins`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ user_id: newAdminId })
          .expect(404, notFound(message));

        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
        expect(userSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic and does not save',
      async (language, message) => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${deleted.id}/admins`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ user_id: newAdminId })
          .expect(404, notFound(message));

        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'en',
        'One or more clinic administrators are already assigned to another clinic.',
      ],
      [
        'vi',
        'Một hoặc nhiều quản trị viên phòng khám đã được gán cho phòng khám khác.',
      ],
    ])(
      'returns 409 in %s for a duplicate assignment and does not save twice',
      async (language, message) => {
        userFindOne.mockResolvedValue({
          ...existingClinicAdmin,
          id: sunriseAdmin.user_id,
        });

        await request(app.getHttpServer())
          .post(`/api/clinics/${sunrise.id}/admins`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ user_id: sunriseAdmin.user_id })
          .expect(409, {
            statusCode: 409,
            message,
            error: 'Conflict',
          });

        expect(adminFindOne).toHaveBeenCalledWith({
          where: { user_id: sunriseAdmin.user_id },
        });
        expect(adminSave).not.toHaveBeenCalled();
        expect(userSave).not.toHaveBeenCalled();
      },
    );

    it('does not leave a partial assignment when the clinic_admins write fails', async () => {
      userFindOne.mockResolvedValue({ ...newAdmin });
      adminSave.mockRejectedValueOnce(new Error('clinic_admins write failed'));
      const errorLog = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        await request(app.getHttpServer())
          .post(`/api/clinics/${riverside.id}/admins`)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .send({ user_id: newAdminId })
          .expect(500, {
            statusCode: 500,
            message: 'Internal server error',
          });

        expect(errorLog).toHaveBeenCalledOnce();
        const loggedError = errorLog.mock.calls[0]?.[0];
        expect(loggedError).toBeInstanceOf(Error);
        expect((loggedError as Error).message).toBe(
          'clinic_admins write failed',
        );
        expect(dataSource.transaction).toHaveBeenCalledOnce();
        expect(userSave).toHaveBeenCalledOnce();
        expect(adminSave).toHaveBeenCalledOnce();
      } finally {
        errorLog.mockRestore();
      }
    });

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .post(`/api/clinics/${riverside.id}/admins`)
        .set('Accept-Language', language)
        .send({ user_id: newAdminId })
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(adminSave).not.toHaveBeenCalled();
      expect(userSave).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        'Only accounts with the ADMIN role can assign a clinic administrator.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được gán quản trị viên phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        'Only accounts with the ADMIN role can assign a clinic administrator.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được gán quản trị viên phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not write',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .post(`/api/clinics/${riverside.id}/admins`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .send({ user_id: newAdminId })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(adminSave).not.toHaveBeenCalled();
        expect(userSave).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('documents ADMIN assign with 201, 400, 401, 403, 404, and 409', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation = document.paths['/api/clinics/{clinicId}/admins']?.post;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Gán quản trị viên phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'clinicId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '201': {
            description: 'Quản trị viên đã được gán cho phòng khám.',
          },
          '400': {
            description: 'ID phòng khám hoặc dữ liệu gán không hợp lệ.',
          },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description:
              'Chỉ tài khoản có vai trò ADMIN được gán quản trị viên phòng khám.',
          },
          '404': {
            description: 'Không tìm thấy phòng khám hoặc người dùng.',
          },
          '409': {
            description:
              'Người dùng đã được gán làm quản trị viên của phòng khám này hoặc phòng khám khác.',
          },
        },
      });
      expect(operation?.responses?.['201']).toMatchObject({
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/ClinicAdminAssignmentResponseDto',
            },
          },
        },
      });
    });
  });

  describe('DELETE /api/clinics/:clinicId/admins/:userId', () => {
    const unknownClinicId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const unknownUserId = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    const notFound = (message: string) => ({
      statusCode: 404,
      message,
      error: 'Not Found',
    });

    it('lets ADMIN remove an assignment and keeps the user, role, and other assignments', async () => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}/admins/${sunriseAdmin.user_id}`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, { code: 200, message: 'Success', data: null });

      expect(clinicAdminDelete).toHaveBeenCalledOnce();
      expect(clinicAdminDelete).toHaveBeenCalledWith({
        user_id: sunriseAdmin.user_id,
        clinic_id: sunrise.id,
      });
      expect(userSave).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(adminRows.map((row) => row.user_id)).toEqual([
        sunriseAdminLater.user_id,
        closedAdmin.user_id,
      ]);
      expect(
        adminRows.find((row) => row.user_id === sunriseAdminLater.user_id)?.user
          .email,
      ).toBe(sunriseAdminLater.user.email);

      await request(app.getHttpServer())
        .get(`/api/clinics/${sunrise.id}/admins?page=1&limit=10`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listedAdmin(sunriseAdminLater)],
            meta: { total: 1, page: 1, limit: 10, total_pages: 1 },
          },
        });

      await request(app.getHttpServer())
        .get(`/api/clinics/${closed.id}/admins?page=1&limit=10`)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: {
            items: [listedAdmin(closedAdmin)],
            meta: { total: 1, page: 1, limit: 10, total_pages: 1 },
          },
        });
    });

    it.each([
      ['en', 'Clinic administrator assignment not found.'],
      ['vi', 'Không tìm thấy phân công quản trị viên phòng khám.'],
    ])(
      'returns 404 in %s when the assignment pair is missing and does not delete',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${sunrise.id}/admins/${unknownUserId}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(clinicAdminDelete).not.toHaveBeenCalled();
        expect(adminRows).toHaveLength(3);
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s when the clinic is missing and does not delete',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete(
            `/api/clinics/${unknownClinicId}/admins/${sunriseAdmin.user_id}`,
          )
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(clinicAdminDelete).not.toHaveBeenCalled();
        expect(adminFindOne).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Clinic not found.'],
      ['vi', 'Không tìm thấy phòng khám.'],
    ])(
      'returns 404 in %s for a soft-deleted clinic and does not delete',
      async (language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${deleted.id}/admins/${sunriseAdmin.user_id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(404, notFound(message));

        expect(clinicAdminDelete).not.toHaveBeenCalled();
        expect(adminRows).toHaveLength(3);
      },
    );

    it.each([
      [
        'en',
        '/api/clinics/not-a-uuid/admins/' + sunriseAdmin.user_id,
        'The clinic ID is invalid.',
      ],
      [
        'vi',
        '/api/clinics/not-a-uuid/admins/' + sunriseAdmin.user_id,
        'ID phòng khám không hợp lệ.',
      ],
      [
        'en',
        `/api/clinics/${sunrise.id}/admins/not-a-uuid`,
        'The user ID is invalid.',
      ],
      [
        'vi',
        `/api/clinics/${sunrise.id}/admins/not-a-uuid`,
        'ID người dùng không hợp lệ.',
      ],
    ])(
      'rejects a non-UUID id in %s before deleting (%s)',
      async (language, path, message) => {
        await request(app.getHttpServer())
          .delete(path)
          .set('Accept-Language', language)
          .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(clinicAdminDelete).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'You are not signed in or your session is invalid.'],
      ['vi', 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.'],
    ])('rejects a missing token in %s', async (language, message) => {
      await request(app.getHttpServer())
        .delete(`/api/clinics/${sunrise.id}/admins/${sunriseAdmin.user_id}`)
        .set('Accept-Language', language)
        .expect(401, {
          statusCode: 401,
          message,
          error: 'Unauthorized',
        });

      expect(clinicAdminDelete).not.toHaveBeenCalled();
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      [
        RoleEnum.CUSTOMER,
        'en',
        'Only accounts with the ADMIN role can remove a clinic administrator.',
      ],
      [
        RoleEnum.CUSTOMER,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được gỡ quản trị viên phòng khám.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'en',
        'Only accounts with the ADMIN role can remove a clinic administrator.',
      ],
      [
        RoleEnum.CLINIC_ADMIN,
        'vi',
        'Chỉ tài khoản có vai trò ADMIN được gỡ quản trị viên phòng khám.',
      ],
    ])(
      'rejects %s in %s and does not delete',
      async (role, language, message) => {
        await request(app.getHttpServer())
          .delete(`/api/clinics/${sunrise.id}/admins/${sunriseAdmin.user_id}`)
          .set('Accept-Language', language)
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .expect(403, {
            statusCode: 403,
            message,
            error: 'Forbidden',
          });

        expect(clinicAdminDelete).not.toHaveBeenCalled();
        expect(createQueryBuilder).not.toHaveBeenCalled();
        expect(adminRows).toHaveLength(3);
      },
    );

    it('documents ADMIN remove assignment with 200, 400, 401, 403, and 404', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      const operation =
        document.paths['/api/clinics/{clinicId}/admins/{userId}']?.delete;

      expect(operation?.tags).toEqual(['Clinics']);
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation).toMatchObject({
        summary: 'Gỡ quản trị viên phòng khám',
        parameters: expect.arrayContaining([
          expect.objectContaining({
            in: 'path',
            name: 'clinicId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
          expect.objectContaining({
            in: 'path',
            name: 'userId',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          }),
        ]),
        responses: {
          '200': {
            description: 'Phân công quản trị viên phòng khám đã được gỡ.',
          },
          '400': {
            description: 'ID phòng khám hoặc ID người dùng không hợp lệ.',
          },
          '401': {
            description:
              'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
          },
          '403': {
            description:
              'Chỉ tài khoản có vai trò ADMIN được gỡ quản trị viên phòng khám.',
          },
          '404': {
            description:
              'Không tìm thấy phòng khám hoặc phân công quản trị viên.',
          },
        },
      });
    });
  });
});

function clinic(values: {
  id: string;
  name: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  latitude: string | null;
  longitude: string | null;
  logo_url: string | null;
  is_active: boolean;
  created_at: string;
  deleted_at?: Date | null;
}): ClinicEntity {
  return {
    ...values,
    created_at: new Date(values.created_at),
    updated_at: new Date(values.created_at),
    deleted_at: values.deleted_at ?? null,
  } as ClinicEntity;
}

function likeNeedle(value: unknown): string {
  return typeof value === 'string'
    ? value.replaceAll('%', '').toLowerCase()
    : '';
}

function compareClinic(
  left: ClinicEntity,
  right: ClinicEntity,
  field: 'name' | 'city' | 'created_at',
): number {
  const a = sortValue(left, field);
  const b = sortValue(right, field);
  if (a === b) {
    return 0;
  }
  if (a === null || b === null) {
    return a === null ? 1 : -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b));
}

function sortValue(
  item: ClinicEntity,
  field: 'name' | 'city' | 'created_at',
): string | number | null {
  const value = item[field];
  if (value == null) {
    return null;
  }
  return value instanceof Date ? value.getTime() : value;
}

function listed(item: ClinicEntity) {
  return {
    id: item.id,
    name: item.name,
    description: item.description ?? null,
    phone: item.phone ?? null,
    email: item.email ?? null,
    address: item.address ?? null,
    city: item.city ?? null,
    latitude: item.latitude === null ? null : Number(item.latitude),
    longitude: item.longitude === null ? null : Number(item.longitude),
    logo_url: item.logo_url ?? null,
    is_active: item.is_active,
    created_at: new Date(item.created_at).toISOString(),
    updated_at: new Date(item.updated_at).toISOString(),
  };
}

function clinicAdmin(values: {
  user_id: string;
  clinic_id: string;
  joined_at: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
}): ClinicAdminEntity {
  return {
    user_id: values.user_id,
    clinic_id: values.clinic_id,
    joined_at: new Date(values.joined_at),
    user: {
      id: values.user_id,
      email: values.email,
      full_name: values.full_name,
      phone: values.phone,
      avatar_url: values.avatar_url,
      password_hash: 'secret-hash-must-not-leak',
      deleted_at: null,
    },
  } as unknown as ClinicAdminEntity;
}

function listedAdmin(item: ClinicAdminEntity) {
  return {
    user_id: item.user_id,
    clinic_id: item.clinic_id,
    joined_at: new Date(item.joined_at).toISOString(),
    email: item.user.email,
    full_name: item.user.full_name,
    phone: item.user.phone ?? null,
    avatar_url: item.user.avatar_url ?? null,
  };
}
