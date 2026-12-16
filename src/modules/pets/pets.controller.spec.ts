import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import ImageKit from '@imagekit/nodejs';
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
import { IMAGEKIT_CLIENT } from '../media/media.constants.js';
import { MediaService } from '../media/media.service.js';
import { PetEntity } from './entities/pet.entity.js';
import { PetsController } from './pets.controller.js';
import { PetsService } from './pets.service.js';

describe('Pets API', () => {
  const getFile = vi.fn();
  const save = vi.fn((pet: Partial<PetEntity>) =>
    Promise.resolve({ ...pet, id: minimalPet.id }),
  );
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
        MediaService,
        { provide: IMAGEKIT_CLIENT, useValue: { files: { get: getFile } } },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(PetEntity),
          useValue: {
            find,
            findOneBy,
            create: (pet: Partial<PetEntity>) => pet,
            save,
          },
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
    getFile.mockReset();
    save.mockClear();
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

  describe('POST /api/pets', () => {
    const body = { name: 'Luna', species: 'Cat' };
    const image = {
      fileType: 'image',
      filePath: '/petcare/pets/milo.png',
      url: completePet.avatar_url,
    };
    const post = () => request(app.getHttpServer()).post('/api/pets');
    const register = (data: object, language = 'en') =>
      post()
        .auth(tokenFor('alice'), { type: 'bearer' })
        .set('Accept-Language', language)
        .send(data);

    it.each(['Dog', 'Cat', 'Rabbit', 'Hamster', 'Bird', 'Fish'])(
      'accepts the predefined species %s',
      async (species) => {
        const result = await register({ ...body, species }).expect(201);
        expect(result.body.data.species).toBe(species);
        expect(result.body.data).not.toHaveProperty('species_other');
      },
    );

    it('stores and returns the trimmed custom name in species', async () => {
      await register({
        ...body,
        species: 'Other',
        species_other: '  Rùa  ',
      }).expect(201, {
        code: 201,
        message: 'Success',
        data: { ...minimalPet, species: 'Rùa' },
      });
      const { id: _id, ...profile } = minimalPet;
      expect(save).toHaveBeenCalledExactlyOnceWith({
        ...profile,
        species: 'Rùa',
        owner_user_id: 'alice',
      });
    });

    it.each([
      ['vi', 'Khi chọn Other'],
      ['en', 'Enter a species name'],
    ])(
      'translates the missing custom name in %s',
      async (language, message) => {
        const result = await register(
          { ...body, species: 'Other' },
          language,
        ).expect(400);
        expect(result.body.message).toEqual([expect.stringContaining(message)]);
        expect(save).not.toHaveBeenCalled();
      },
    );

    it('creates a minimal pet and takes ownership only from the token', async () => {
      await register({
        name: ' Luna ',
        species: ' Cat ',
      }).expect(201, { code: 201, message: 'Success', data: minimalPet });
      const { id: _id, ...profile } = minimalPet;
      expect(save).toHaveBeenCalledExactlyOnceWith({
        ...profile,
        owner_user_id: 'alice',
      });
      expect(getFile).not.toHaveBeenCalled();
    });

    it.each([
      ['owner_user_id', 'vi', 'Trường owner_user_id không được phép gửi.'],
      ['id', 'en', 'Field id is not allowed.'],
      ['avatar_url', 'en', 'Field avatar_url is not allowed.'],
      ['unexpected', 'vi', 'Trường unexpected không được phép gửi.'],
    ])(
      'rejects extra field %s before lookup or save',
      async (field, language, message) => {
        const response = await register(
          { ...body, avatar_file_id: 'file-1', [field]: '123' },
          language,
        ).expect(400);
        expect(response.body.message).toEqual([message]);
        expect(getFile).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
      },
    );

    it('returns the complete profile with the verified avatar URL', async () => {
      getFile.mockResolvedValue(image);
      const { id: _id, avatar_url, ...profile } = completePet;
      await register({
        ...profile,
        weight: 12.4,
        avatar_file_id: 'file-1',
      }).expect(201, {
        code: 201,
        message: 'Success',
        data: { ...completePet, id: minimalPet.id, weight: 12.4 },
      });
      expect(getFile).toHaveBeenCalledExactlyOnceWith('file-1');
      expect(save).toHaveBeenCalledExactlyOnceWith({
        ...profile,
        avatar_url,
        owner_user_id: 'alice',
      });
    });

    it.each(['Male', 'Female', 'Unknown', null])(
      'preserves gender %s',
      async (gender) => {
        const result = await register({
          ...body,
          gender,
          avatar_file_id: null,
        }).expect(201);
        expect(result.body.data.gender).toBe(gender);
      },
    );

    it.each([
      { name: undefined },
      { species: undefined },
      { species: 'Mèo' },
      { species: 'cat' },
      { species: 'Other', species_other: '' },
      { species: 'Other', species_other: '   ' },
      { species: 'Other', species_other: null },
      { species: 'Other', species_other: 123 },
      { species: 'Cat', species_other: 'Rùa' },
      { species: 'Cat', species_other: null },
      { name: '  ' },
      { species: 5 },
      { breed: 1 },
      { notes: [] },
      { color: false },
      { gender: 'Other' },
      { date_of_birth: '2023-02-29' },
      { date_of_birth: '2999-01-01' },
      { date_of_birth: '2020-01-01T00:00:00Z' },
      { weight: 0 },
      { weight: -1 },
      { weight: '2' },
      { avatar_file_id: ' ' },
      { avatar_file_id: '../file' },
    ])('rejects invalid input %j before persistence', async (fields) => {
      await register({ ...body, ...fields }).expect(400);
      expect(save).not.toHaveBeenCalled();
      expect(getFile).not.toHaveBeenCalled();
    });

    it.each([
      ['vi', 'Vui lòng nhập tên thú cưng.'],
      ['en', 'Enter a pet name.'],
    ])('translates validation errors in %s', async (lang, message) => {
      const result = await register({ species: 'Dog' }, lang).expect(400);
      expect(result.body.message).toEqual([message]);
    });

    it('requires a customer before inspecting the photo', async () => {
      const payload = { ...body, avatar_file_id: 'file-1' };
      await post().send(payload).expect(401);
      await post()
        .auth('invalid', { type: 'bearer' })
        .send(payload)
        .expect(401);
      await post()
        .auth(tokenFor('staff', RoleEnum.ADMIN), { type: 'bearer' })
        .set('Accept-Language', 'vi')
        .send(payload)
        .expect(403, {
          statusCode: 403,
          error: 'Forbidden',
          message: 'Chỉ tài khoản có vai trò CUSTOMER được đăng ký thú cưng.',
        });
      expect(save).not.toHaveBeenCalled();
      expect(getFile).not.toHaveBeenCalled();
    });

    it.each([
      { filePath: '/petcare/avatars/milo.png' },
      { filePath: '/petcare/pets-other/milo.png' },
      { fileType: 'non-image' },
      { url: null },
      { url: 'https://' },
    ])('rejects an invalid image %j', async (invalid) => {
      getFile.mockResolvedValue({ ...image, ...invalid });
      await register({ ...body, avatar_file_id: 'file-1' }).expect(400);
      expect(save).not.toHaveBeenCalled();
    });

    it('distinguishes a missing image from an unavailable provider', async () => {
      const payload = { ...body, avatar_file_id: 'file-1' };
      getFile.mockRejectedValueOnce(
        new ImageKit.NotFoundError(404, {}, 'Missing', new Headers()),
      );
      await register(payload).expect(400);
      getFile.mockRejectedValueOnce(new Error('unavailable'));
      await register(payload).expect(502);
      expect(save).not.toHaveBeenCalled();
    });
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

    expect(document.components?.schemas?.CreatePetDto).toMatchObject({
      required: ['name', 'species'],
      properties: {
        gender: { enum: ['Male', 'Female', 'Unknown'] },
        species: {
          enum: ['Dog', 'Cat', 'Rabbit', 'Hamster', 'Bird', 'Fish', 'Other'],
        },
        species_other: { type: 'string' },
      },
    });
    expect(document.paths['/api/pets']?.post?.responses).toMatchObject({
      '201': {},
      '400': {},
      '401': {},
      '403': {},
      '502': {},
    });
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
