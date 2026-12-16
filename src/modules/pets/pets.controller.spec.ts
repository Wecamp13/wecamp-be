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
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor.js';
import { JwtAuthGuard } from '../auth/guards/auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { JwtStrategy } from '../auth/strategies/auth.strategy.js';
import { PetEntity } from './entities/pet.entity.js';
import { PetsController } from './pets.controller.js';
import { PetsService } from './pets.service.js';

describe('Pets API', () => {
  const secret = 'pets-endpoint-test-secret';
  const jwt = new JwtService({ secret });
  const qb = {
    leftJoin: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn(),
    getOne: vi.fn(),
  };
  const createQueryBuilder = vi.fn(() => qb);
  const owner = {
    id: '0c442ae0-e111-44aa-baa2-428aeb77409a',
    full_name: 'Alice',
    email: 'alice@example.com',
    phone: null,
  };
  const otherOwnerPetId = '6eba551c-073c-4fb5-96c1-7c124abd64cb';
  const missingPetId = '082de563-f430-42e6-bae1-4155af2bce6c';
  const minimalPet = {
    id: '88de8ff0-7bee-4e0c-a38d-534a163ea652',
    name: 'Luna',
    species: 'Cat',
    breed: null,
    gender: null,
    date_of_birth: null,
    weight: null,
    color: null,
    notes: null,
    avatar_url: null,
  };
  const completePet = {
    id: 'ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf',
    name: 'Milo',
    species: 'Dog',
    breed: 'Beagle',
    gender: 'Male',
    date_of_birth: '2022-06-15',
    weight: '12.4',
    color: 'Tri-color',
    notes: 'Likes long walks',
    avatar_url: 'https://example.com/milo.png',
  };
  let app: INestApplication<App>;

  const tokenFor = (sub: string, role = RoleEnum.CUSTOMER) =>
    jwt.sign({ sub, roles: [role], jti: `test-${sub}` });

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
      controllers: [PetsController],
      providers: [
        PetsService,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(PetEntity),
          useValue: { createQueryBuilder },
        },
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

  beforeEach(() => {
    vi.clearAllMocks();
    qb.getManyAndCount.mockResolvedValue([[], 0]);
    qb.getOne.mockResolvedValue(null);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  const list = (query: object = {}, role = RoleEnum.CUSTOMER) =>
    request(app.getHttpServer())
      .get('/api/pets')
      .query(query)
      .auth(tokenFor('alice', role), { type: 'bearer' });

  it('limits customer search and totals to owned pets and omits owner data', async () => {
    qb.getManyAndCount.mockResolvedValue([
      [{ ...completePet, owner }, minimalPet],
      2,
    ]);
    await list({ search: 'Mi' }).expect(200, {
      code: 200,
      message: 'Success',
      data: {
        items: [{ ...completePet, weight: 12.4 }, minimalPet],
        meta: { page: 1, limit: 10, total: 2, total_pages: 1 },
      },
    });
    expect(qb.andWhere).toHaveBeenCalledWith('pet.owner_user_id = :viewerId', {
      viewerId: 'alice',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('(pet.name ILIKE :term)', {
      term: '%Mi%',
    });
    expect(qb.leftJoin).not.toHaveBeenCalled();
    expect(qb.orderBy).toHaveBeenCalledWith('pet.created_at', 'DESC');
    expect(qb.addOrderBy).toHaveBeenCalledWith('pet.id', 'DESC');
  });

  it('returns an empty page when no pets match', async () => {
    await list().expect(200, {
      code: 200,
      message: 'Success',
      data: {
        items: [],
        meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
      },
    });
  });

  it('paginates admin search and exposes only the owner summary', async () => {
    qb.getManyAndCount.mockResolvedValue([[{ ...minimalPet, owner }], 11]);
    const res = await list(
      {
        page: 3,
        limit: 5,
        sort_by: 'name',
        sort_order: 'ASC',
        search: 'Alice',
        species: 'Cat',
        gender: 'Female',
        owner_user_id: owner.id,
      },
      RoleEnum.ADMIN,
    ).expect(200);
    expect(res.body.data).toEqual({
      items: [
        { ...minimalPet, owner: { id: owner.id, full_name: owner.full_name } },
      ],
      meta: { total: 11, page: 3, limit: 5, total_pages: 3 },
    });
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(5);
    expect(qb.orderBy).toHaveBeenCalledWith('pet.name', 'ASC');
    expect(qb.andWhere).toHaveBeenCalledWith('pet.owner_user_id = :ownerId', {
      ownerId: owner.id,
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('owner.email ILIKE'),
      { term: '%Alice%' },
    );
    expect(qb.andWhere).toHaveBeenCalledWith('pet.gender = :gender', {
      gender: 'Female',
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('pet.species'),
      { species: 'Cat' },
    );
  });

  it('rejects a customer owner filter', async () => {
    await list({ owner_user_id: owner.id }).expect(400);
    expect(qb.getManyAndCount).not.toHaveBeenCalled();
  });

  it.each([
    { page: 0 },
    { page: 'abc' },
    { limit: -1 },
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { sort_by: 'password_hash' },
    { sort_order: 'INVALID' },
    { gender: 'Other' },
    { owner_user_id: 'bad' },
    { extra: 'test' },
  ])('rejects invalid query %j', async (query) => {
    await list(query, RoleEnum.ADMIN).expect(400);
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });

  it.each([
    ['vi', 'Tham số truy vấn không hợp lệ: limit.'],
    ['en', 'Invalid query parameter: limit.'],
  ])('localizes query errors in %s', async (language, message) => {
    const result = await list({ limit: 0 })
      .set('Accept-Language', language)
      .expect(400);
    expect(result.body.message).toContain(message);
  });

  it('rejects missing and invalid tokens before querying pets', async () => {
    await request(app.getHttpServer()).get('/api/pets').expect(401, {
      statusCode: 401,
      message: 'You are not signed in or your session is invalid.',
      error: 'Unauthorized',
    });
    await request(app.getHttpServer())
      .get('/api/pets')
      .set('Accept-Language', 'vi')
      .auth('invalid-token', { type: 'bearer' })
      .expect(401, {
        statusCode: 401,
        message: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
        error: 'Unauthorized',
      });
    expect(createQueryBuilder).not.toHaveBeenCalled();
  });

  it.each([
    {
      role: RoleEnum.CLINIC_ADMIN,
      language: 'vi',
      message: 'Bạn không có quyền xem thông tin thú cưng.',
    },
    {
      role: RoleEnum.CLINIC_ADMIN,
      language: 'en',
      message: 'You do not have permission to view pets.',
    },
  ])(
    'rejects the $role role with a message in $language before querying pets',
    async ({ role, language, message }) => {
      await request(app.getHttpServer())
        .get('/api/pets')
        .set('Accept-Language', language)
        .auth(tokenFor('staff', role), { type: 'bearer' })
        .expect(403, {
          statusCode: 403,
          message,
          error: 'Forbidden',
        });
      expect(createQueryBuilder).not.toHaveBeenCalled();
    },
  );

  it('documents a paginated response with nullable profile properties', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(document.paths['/api/pets']?.get?.responses).toMatchObject({
      '200': {
        description: 'Danh sách thú cưng chưa bị xóa và thông tin phân trang.',
      },
      '401': {
        description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
      },
      '403': {
        description: 'Bạn không có quyền xem thông tin thú cưng.',
      },
    });
    expect(document.paths['/api/pets']?.get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'page',
          required: false,
          schema: expect.objectContaining({ type: 'integer', default: 1 }),
        }),
        expect.objectContaining({
          name: 'limit',
          required: false,
          schema: expect.objectContaining({ type: 'integer', default: 10 }),
        }),
      ]),
    );
    expect(document.components?.schemas?.PetPageDto).toMatchObject({
      properties: {
        items: {
          type: 'array',
          items: { $ref: '#/components/schemas/PetSummaryDto' },
        },
        meta: {},
      },
    });
    expect(document.components?.schemas?.PetSummaryDto).toMatchObject({
      required: Object.keys(minimalPet),
      properties: {
        date_of_birth: { type: 'string', format: 'date', nullable: true },
        weight: { type: 'number', nullable: true },
        avatar_url: { type: 'string', nullable: true },
      },
    });
  });

  describe('GET /api/pets/:id', () => {
    it.each([{ ...completePet, weight: 12.4 }, minimalPet])(
      'returns the single owned pet $name as a profile object',
      async (pet) => {
        qb.getOne.mockResolvedValue({ ...pet, owner });
        await request(app.getHttpServer())
          .get(`/api/pets/${pet.id}?owner_user_id=bob`)
          .auth(tokenFor('alice'), { type: 'bearer' })
          .expect(200, { code: 200, message: 'Success', data: pet });

        expect(qb.andWhere).toHaveBeenCalledWith('pet.id = :id', {
          id: pet.id,
        });
        expect(qb.andWhere).toHaveBeenCalledWith(
          'pet.owner_user_id = :viewerId',
          { viewerId: 'alice' },
        );
      },
    );

    it.each([
      ['en', 'The pet ID is invalid.'],
      ['vi', 'ID thú cưng không hợp lệ.'],
    ])(
      'rejects malformed IDs in %s before querying the database',
      async (language, message) => {
        await request(app.getHttpServer())
          .get('/api/pets/invalid-id')
          .set('Accept-Language', language)
          .auth(tokenFor('alice'), { type: 'bearer' })
          .expect(400, {
            statusCode: 400,
            message,
            error: 'Bad Request',
          });

        expect(qb.getOne).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['en', 'Pet not found.'],
      ['vi', 'Không tìm thấy thú cưng.'],
    ])(
      'returns the same 404 in %s for missing and inaccessible pets',
      async (language, message) => {
        for (const id of [missingPetId, otherOwnerPetId]) {
          await request(app.getHttpServer())
            .get(`/api/pets/${id}`)
            .set('Accept-Language', language)
            .auth(tokenFor('alice'), { type: 'bearer' })
            .expect(404, { statusCode: 404, message, error: 'Not Found' });
        }

        expect(qb.getOne).toHaveBeenCalledTimes(2);
      },
    );

    it('rejects unauthenticated requests and staff before querying the database', async () => {
      const path = `/api/pets/${completePet.id}`;
      await request(app.getHttpServer()).get(path).expect(401);
      await request(app.getHttpServer())
        .get(path)
        .auth(tokenFor('staff', RoleEnum.CLINIC_ADMIN), { type: 'bearer' })
        .expect(403);
      expect(qb.getOne).not.toHaveBeenCalled();
    });

    it('allows an admin to view another owner’s pet with contact information', async () => {
      qb.getOne.mockResolvedValue({
        ...minimalPet,
        owner: { ...owner, password_hash: 'private' },
      });
      await request(app.getHttpServer())
        .get('/api/pets/' + minimalPet.id)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(200, {
          code: 200,
          message: 'Success',
          data: { ...minimalPet, owner },
        });
      expect(qb.andWhere).toHaveBeenCalledExactlyOnceWith('pet.id = :id', {
        id: minimalPet.id,
      });
    });

    it('documents the UUID parameter and a single profile object', () => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );

      expect(document.paths['/api/pets/{id}']?.get).toMatchObject({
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
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PetDetailsResponseDto' },
              },
            },
          },
          '400': {},
          '401': {},
          '403': {},
          '404': {},
        },
      });
      expect(document.components?.schemas?.PetDetailsResponseDto).toMatchObject(
        {
          properties: { data: { $ref: '#/components/schemas/PetDetailsDto' } },
        },
      );
    });
  });
});
