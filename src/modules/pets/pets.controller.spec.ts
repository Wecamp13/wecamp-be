import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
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
  const find = vi.fn<(options: FindManyOptions<PetEntity>) => unknown>();
  const findOneBy =
    vi.fn<(where: { id: string; owner_user_id: string }) => unknown>();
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
          useValue: { find, findOneBy },
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: { get: vi.fn().mockResolvedValue(null) },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  beforeEach(() => {
    const pets = [
      { ...completePet, owner_user_id: 'alice' },
      { ...minimalPet, owner_user_id: 'alice' },
      { ...minimalPet, id: otherOwnerPetId, owner_user_id: 'bob' },
    ];
    findOneBy.mockReset();
    findOneBy.mockImplementation(
      ({ id, owner_user_id }) =>
        pets.find(
          (pet) => pet.id === id && pet.owner_user_id === owner_user_id,
        ) ?? null,
    );
    find.mockReset();
    find.mockImplementation(({ where }) => {
      if (Array.isArray(where) || !where) {
        throw new Error('Expected a single owner filter');
      }

      return pets.filter((pet) => pet.owner_user_id === where.owner_user_id);
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  it('returns only the authenticated owner’s pets with the full response shape', async () => {
    await request(app.getHttpServer())
      .get('/api/pets?owner_user_id=bob')
      .auth(tokenFor('alice'), { type: 'bearer' })
      .expect(200, {
        code: 200,
        message: 'Success',
        data: [{ ...completePet, weight: 12.4 }, minimalPet],
      });

    expect(find).toHaveBeenCalledExactlyOnceWith({
      where: { owner_user_id: 'alice' },
      order: { created_at: 'DESC', id: 'DESC' },
    });
  });

  it('returns an empty list for a customer without pets', async () => {
    await request(app.getHttpServer())
      .get('/api/pets')
      .auth(tokenFor('empty-customer'), { type: 'bearer' })
      .expect(200, { code: 200, message: 'Success', data: [] });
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
    expect(find).not.toHaveBeenCalled();
  });

  it.each([
    {
      role: RoleEnum.ADMIN,
      language: 'vi',
      message: 'Chỉ tài khoản có vai trò CUSTOMER được xem danh sách thú cưng.',
    },
    {
      role: RoleEnum.CLINIC_ADMIN,
      language: 'en',
      message: 'Only accounts with the CUSTOMER role can view the pet list.',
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
      expect(find).not.toHaveBeenCalled();
    },
  );

  it('documents an array response with nullable profile properties', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(document.paths['/api/pets']?.get?.responses).toMatchObject({
      '200': {
        description:
          'Danh sách thú cưng của khách hàng, có thể là danh sách rỗng.',
      },
      '401': {
        description: 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.',
      },
      '403': {
        description:
          'Chỉ tài khoản có vai trò CUSTOMER được xem danh sách thú cưng.',
      },
    });
    expect(document.components?.schemas?.PetListResponseDto).toMatchObject({
      properties: {
        data: {
          type: 'array',
          items: { $ref: '#/components/schemas/PetListItemDto' },
        },
      },
    });
    expect(document.components?.schemas?.PetListItemDto).toMatchObject({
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
        await request(app.getHttpServer())
          .get(`/api/pets/${pet.id}?owner_user_id=bob`)
          .auth(tokenFor('alice'), { type: 'bearer' })
          .expect(200, { code: 200, message: 'Success', data: pet });

        expect(findOneBy).toHaveBeenCalledExactlyOnceWith({
          id: pet.id,
          owner_user_id: 'alice',
        });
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

        expect(findOneBy).not.toHaveBeenCalled();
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

        expect(findOneBy.mock.calls).toEqual([
          [{ id: missingPetId, owner_user_id: 'alice' }],
          [{ id: otherOwnerPetId, owner_user_id: 'alice' }],
        ]);
      },
    );

    it('rejects unauthenticated requests and staff before querying the database', async () => {
      const path = `/api/pets/${completePet.id}`;
      await request(app.getHttpServer()).get(path).expect(401);
      await request(app.getHttpServer())
        .get(path)
        .auth(tokenFor('admin', RoleEnum.ADMIN), { type: 'bearer' })
        .expect(403);
      expect(findOneBy).not.toHaveBeenCalled();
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
          properties: { data: { $ref: '#/components/schemas/PetListItemDto' } },
        },
      );
    });
  });
});
