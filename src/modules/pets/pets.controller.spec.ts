import { fileURLToPath } from 'node:url';
import ImageKit from '@imagekit/nodejs';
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
  const qb = {
    softDelete: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn(),
    getOne: vi.fn(),
    getExists: vi.fn(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn(),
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
        MediaService,
        { provide: IMAGEKIT_CLIENT, useValue: { files: { get: getFile } } },
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: getRepositoryToken(PetEntity),
          useValue: {
            createQueryBuilder,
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
    vi.clearAllMocks();
    getFile.mockReset();
    qb.getManyAndCount.mockResolvedValue([[], 0]);
    qb.getOne.mockResolvedValue(null);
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
      for (const role of [RoleEnum.ADMIN, RoleEnum.CLINIC_ADMIN]) {
        await post()
          .auth(tokenFor('staff', role), { type: 'bearer' })
          .set('Accept-Language', 'vi')
          .send(payload)
          .expect(403, {
            statusCode: 403,
            error: 'Forbidden',
            message: 'Chỉ tài khoản có vai trò CUSTOMER được đăng ký thú cưng.',
          });
      }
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

  describe('DELETE /api/pets/:id', () => {
    const remove = (id: string, role = RoleEnum.CUSTOMER) =>
      request(app.getHttpServer())
        .delete('/api/pets/' + id)
        .auth(tokenFor('alice', role), { type: 'bearer' });

    beforeEach(() => {
      qb.execute.mockReset().mockResolvedValue({ affected: 1 });
    });

    it('soft-deletes only the authenticated customer’s pet in one write', async () => {
      await remove(completePet.id)
        .query({ owner_user_id: 'bob' })
        .expect(200, { code: 200, message: 'Success', data: null });
      expect(qb.softDelete).toHaveBeenCalledOnce();
      expect(qb.where).toHaveBeenCalledWith({
        id: completePet.id,
        owner_user_id: 'alice',
      });
      expect(qb.execute).toHaveBeenCalledOnce();
      expect(qb.getOne).not.toHaveBeenCalled();
      expect(getFile).not.toHaveBeenCalled();
    });

    it('allows an admin to soft-delete a pet across owners', async () => {
      await remove(otherOwnerPetId, RoleEnum.ADMIN).expect(200);
      expect(qb.softDelete).toHaveBeenCalledOnce();
      expect(qb.where).toHaveBeenCalledWith({ id: otherOwnerPetId });
      expect(qb.execute).toHaveBeenCalledOnce();
    });

    it.each([
      ['en', 'Pet not found.'],
      ['vi', 'Không tìm thấy thú cưng.'],
    ])(
      'hides missing and inaccessible pets in %s',
      async (language, message) => {
        qb.execute.mockResolvedValue({ affected: 0 });
        for (const id of [missingPetId, otherOwnerPetId]) {
          await remove(id).set('Accept-Language', language).expect(404, {
            statusCode: 404,
            error: 'Not Found',
            message,
          });
        }
      },
    );

    it('returns 404 for a repeated deletion even by an admin', async () => {
      qb.execute
        .mockResolvedValueOnce({ affected: 1 })
        .mockResolvedValueOnce({ affected: 0 });
      await remove(minimalPet.id).expect(200);
      await remove(minimalPet.id, RoleEnum.ADMIN).expect(404);
    });

    it('rejects malformed IDs, missing and invalid credentials before writing', async () => {
      const path = '/api/pets/' + minimalPet.id;
      await remove('invalid-id').expect(400);
      await request(app.getHttpServer()).delete(path).expect(401);
      await request(app.getHttpServer())
        .delete(path)
        .auth('invalid', { type: 'bearer' })
        .expect(401);
      await request(app.getHttpServer())
        .delete(path)
        .auth(tokenFor(''), { type: 'bearer' })
        .expect(403);
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      ['en', 'You do not have permission to delete pets.'],
      ['vi', 'Bạn không có quyền xóa thú cưng.'],
    ])('denies clinic admins in %s', async (language, message) => {
      await remove(minimalPet.id, RoleEnum.CLINIC_ADMIN)
        .set('Accept-Language', language)
        .expect(403, { statusCode: 403, error: 'Forbidden', message });
      expect(createQueryBuilder).not.toHaveBeenCalled();
    }); // Đóng it.each
  });
  describe('PATCH /api/pets/:id', () => {
    const patch = (id = completePet.id) =>
      request(app.getHttpServer()).patch('/api/pets/' + id);
    const edit = (
      body: object,
      role = RoleEnum.CUSTOMER,
      id = completePet.id,
    ) => patch(id).auth(tokenFor('alice', role), { type: 'bearer' }).send(body);
    const withImage = { name: 'Luna', weight: 5.2, avatar_file_id: 'file-1' };

    beforeEach(() => {
      qb.getExists.mockResolvedValue(true);
      qb.execute.mockResolvedValue({ raw: [completePet] });
    });

    it('updates only supplied fields and checks ownership on both read and write', async () => {
      qb.execute.mockResolvedValue({
        raw: [{ ...completePet, name: 'Luna', weight: '5.2' }],
      });
      await edit({ name: ' Luna ', weight: 5.2 }).expect(200, {
        code: 200,
        message: 'Success',
        data: { ...completePet, name: 'Luna', weight: 5.2 },
      });
      expect(qb.set).toHaveBeenCalledWith({ name: 'Luna', weight: '5.2' });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'pet.owner_user_id = :viewerId',
        { viewerId: 'alice' },
      );
      expect(qb.where).toHaveBeenCalledWith('id = :id', { id: completePet.id });
      expect(qb.andWhere).toHaveBeenCalledWith('owner_user_id = :viewerId', {
        viewerId: 'alice',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('deleted_at IS NULL');
      expect(getFile).not.toHaveBeenCalled();
    });

    it('allows admin edits across owners without exposing owner data', async () => {
      qb.execute.mockResolvedValue({
        raw: [
          {
            ...minimalPet,
            id: otherOwnerPetId,
            species: 'Rùa',
            owner_user_id: 'bob',
          },
        ],
      });
      const response = await edit(
        { species: 'Other', species_other: ' Rùa ' },
        RoleEnum.ADMIN,
        otherOwnerPetId,
      ).expect(200);
      expect(response.body.data).toEqual({
        ...minimalPet,
        id: otherOwnerPetId,
        species: 'Rùa',
      });
      expect(qb.set).toHaveBeenCalledWith({ species: 'Rùa' });
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('owner_user_id'),
        expect.anything(),
      );
    });

    it('clears optional values and removes the avatar reference without calling ImageKit', async () => {
      await edit({
        notes: ' ',
        weight: null,
        gender: null,
        avatar_file_id: null,
      }).expect(200);
      expect(qb.set).toHaveBeenCalledWith({
        notes: null,
        weight: null,
        gender: null,
        avatar_url: null,
      });
      expect(getFile).not.toHaveBeenCalled();
    });

    it('writes the validated avatar together with all changes in one update', async () => {
      const url = 'https://example.com/luna.png';
      getFile.mockResolvedValue({
        fileType: 'image',
        filePath: '/petcare/pets/luna.png',
        url,
      });
      await edit(withImage).expect(200);
      expect(getFile).toHaveBeenCalledWith('file-1');
      expect(qb.set).toHaveBeenCalledWith({
        name: 'Luna',
        weight: '5.2',
        avatar_url: url,
      });
      expect(qb.execute).toHaveBeenCalledTimes(1);
      expect(save).not.toHaveBeenCalled();
    });

    it('never writes other fields when an avatar is invalid or ImageKit fails', async () => {
      getFile.mockResolvedValueOnce({
        fileType: 'image',
        filePath: '/petcare/avatars/luna.png',
        url: completePet.avatar_url,
      });
      await edit(withImage).expect(400);
      getFile.mockRejectedValueOnce(
        new ImageKit.NotFoundError(404, {}, 'Missing', new Headers()),
      );
      await edit(withImage).expect(400);
      getFile.mockRejectedValueOnce(new Error('unavailable'));
      await edit(withImage).expect(502);
      expect(qb.update).not.toHaveBeenCalled();
      expect(qb.execute).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      {},
      { name: null },
      { name: '  ' },
      { species: null },
      { species: 'Other' },
      { species: 'Other', species_other: ' ' },
      { species: 'Cat', species_other: 'Rùa' },
      { species_other: 'Rùa' },
      { species: 'Fox' },
      { gender: 'Invalid' },
      { date_of_birth: '3000-01-01' },
      { weight: 0 },
      { weight: -1 },
      { avatar_file_id: '' },
      { avatar_url: 'https://example.com/a.png' },
      { id: otherOwnerPetId },
      { deleted_at: null },
      { unknown: true },
    ])('rejects invalid changes %j', async (body) => {
      await edit(body).expect(400);
      expect(qb.execute).not.toHaveBeenCalled();
      expect(getFile).not.toHaveBeenCalled();
    });

    it.each([RoleEnum.CUSTOMER, RoleEnum.ADMIN])(
      'rejects owner changes by %s',
      async (role) => {
        await edit({ ...withImage, owner_user_id: 'bob' }, role).expect(400);
        expect(getFile).not.toHaveBeenCalled();
        expect(qb.execute).not.toHaveBeenCalled();
      },
    );

    it('checks the token, role and UUID before looking up a pet', async () => {
      await patch().send(withImage).expect(401);
      await patch()
        .auth('invalid', { type: 'bearer' })
        .send(withImage)
        .expect(401);
      await edit(withImage, RoleEnum.CUSTOMER, 'invalid').expect(400);
      for (const [language, message] of [
        ['vi', 'Bạn không có quyền cập nhật thú cưng.'],
        ['en', 'You do not have permission to update pets.'],
      ]) {
        const result = await edit(withImage, RoleEnum.CLINIC_ADMIN)
          .set('Accept-Language', language)
          .expect(403);
        expect(result.body.message).toBe(message);
      }
      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(getFile).not.toHaveBeenCalled();
    });

    it('hides inaccessible and missing pets before checking the avatar', async () => {
      qb.getExists.mockResolvedValue(false);
      await edit(withImage, RoleEnum.CUSTOMER, otherOwnerPetId).expect(404);
      await edit(withImage, RoleEnum.ADMIN, missingPetId).expect(404);
      expect(getFile).not.toHaveBeenCalled();
      expect(qb.execute).not.toHaveBeenCalled();
    });

    it('returns 404 when the pet became unavailable before the write', async () => {
      qb.execute.mockResolvedValue({ raw: [] });
      await edit({ name: 'Luna' }).expect(404);
    });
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

  it.each(['Other', 'other', ' OTHER '])(
    'filters the admin Other category with species=%s and preserves combined filters',
    async (species) => {
      qb.getManyAndCount.mockResolvedValue([
        [{ ...minimalPet, species: 'Rùa', owner }],
        2,
      ]);
      const res = await list(
        {
          species,
          search: 'Alice',
          gender: 'Female',
          owner_user_id: owner.id,
          page: 2,
          limit: 1,
          sort_by: 'name',
          sort_order: 'ASC',
        },
        RoleEnum.ADMIN,
      ).expect(200);
      expect(qb.andWhere).toHaveBeenCalledWith(
        'LOWER(pet.species) NOT IN (:...standardSpecies)',
        {
          standardSpecies: ['dog', 'cat', 'rabbit', 'hamster', 'bird', 'fish'],
        },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('owner.email ILIKE'),
        { term: '%Alice%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('pet.gender = :gender', {
        gender: 'Female',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('pet.owner_user_id = :ownerId', {
        ownerId: owner.id,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('pet.name', 'ASC');
      expect(qb.skip).toHaveBeenCalledWith(1);
      expect(qb.take).toHaveBeenCalledWith(1);
      expect(res.body.data).toMatchObject({
        items: [{ species: 'Rùa' }],
        meta: { total: 2, page: 2, limit: 1, total_pages: 2 },
      });
    },
  );

  it('filters an admin list by a specific custom species name', async () => {
    await list({ species: 'Rùa' }, RoleEnum.ADMIN).expect(200);
    expect(qb.andWhere).toHaveBeenCalledWith(
      'LOWER(pet.species) = LOWER(:species)',
      { species: 'Rùa' },
    );
  });

  it('keeps the customer Other filter limited to a literal match and owned pets', async () => {
    await list({ species: 'Other' }).expect(200);
    expect(qb.andWhere).toHaveBeenCalledWith('pet.owner_user_id = :viewerId', {
      viewerId: 'alice',
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      'LOWER(pet.species) = LOWER(:species)',
      { species: 'Other' },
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
    expect(document.paths['/api/pets/{id}']?.delete).toMatchObject({
      parameters: [
        expect.objectContaining({ name: 'id', in: 'path', required: true }),
      ],
      responses: { '200': {}, '400': {}, '401': {}, '403': {}, '404': {} },
    });
    expect(document.paths['/api/pets']?.post?.responses).toMatchObject({
      '201': {},
      '400': {},
      '401': {},
      '403': {},
      '502': {},
    });
    expect(document.paths['/api/pets/{id}']?.patch?.responses).toMatchObject({
      '200': {},
      '400': {},
      '401': {},
      '403': {},
      '404': {},
      '502': {},
    });
    expect(document.components?.schemas?.UpdatePetDto).not.toHaveProperty(
      'required',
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
