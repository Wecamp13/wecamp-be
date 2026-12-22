import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';

import { UsersService } from './users.service.js';
import { UserEntity } from './entities/user.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import type { QueryUserDto } from './dto/query-user.dto.js';
import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';

describe('UsersService', () => {
  let service: UsersService;

  const queryBuilder = {
    leftJoinAndSelect: vi.fn(),
    distinct: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const userRepo = {
    createQueryBuilder: vi.fn(() => queryBuilder),
    exists: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    softDelete: vi.fn(),
  };

  const roleRepo = {
    find: vi.fn(),
  };

  const i18nServiceMock = {
    t: vi.fn((key: string) => key),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    for (const method of Object.values(queryBuilder)) {
      method.mockReturnValue(queryBuilder);
    }

    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        { provide: getRepositoryToken(RoleEntity), useValue: roleRepo },
        { provide: I18nService, useValue: i18nServiceMock },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('defaults sorting to created_at DESC and searches email partially', async () => {
    await service.findAll({
      page: 1,
      limit: 10,
      email: 'gmail',
    } as QueryUserDto);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'user.email ILIKE :email',
      { email: '%gmail%' },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'user.created_at',
      'DESC',
    );
  });

  it('returns every record when limit is -1', async () => {
    queryBuilder.getMany.mockResolvedValue([]);

    const result = await service.findAll({
      page: 1,
      limit: -1,
    } as QueryUserDto);

    expect(queryBuilder.skip).not.toHaveBeenCalled();
    expect(result.meta).toEqual({
      page: 1,
      limit: -1,
      total: 0,
      total_pages: 1,
    });
  });

  describe('create', () => {
    it('hashes the password before persisting the user', async () => {
      const role = { id: 'role-1', name: 'CUSTOMER' } as RoleEntity;
      userRepo.exists.mockResolvedValue(false);
      roleRepo.find.mockResolvedValue([role]);
      userRepo.create.mockImplementation((data: Partial<UserEntity>) => ({
        ...data,
      }));
      let savedUser: Partial<UserEntity> | undefined;
      userRepo.save.mockImplementation(async (user: Partial<UserEntity>) => {
        user.id = 'user-1';
        savedUser = user;
        return user;
      });
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'john.doe@gmail.com',
        roles: [role],
      });

      await service.create({
        email: 'john.doe@gmail.com',
        password: 'StrongPassword123!',
        full_name: 'John Doe',
        role_ids: ['role-1'],
      });

      const persisted = savedUser as Partial<UserEntity>;
      expect(persisted.password_hash).toBeDefined();
      expect(persisted.password_hash).not.toBe('StrongPassword123!');
      expect(
        await comparePassword('StrongPassword123!', persisted.password_hash!),
      ).toBe(true);
      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'john.doe@gmail.com',
          password_hash: expect.not.stringMatching(/^StrongPassword123!$/),
        }),
      );
    });
  });

  describe('update', () => {
    it('hashes a provided password before persisting', async () => {
      const oldHash = await hashPassword('OldPassword123!');
      const user = {
        id: 'user-1',
        email: 'john.doe@gmail.com',
        password_hash: oldHash,
        roles: [],
      } as unknown as UserEntity;
      userRepo.findOne.mockResolvedValue(user);
      userRepo.save.mockImplementation(async (entity: UserEntity) => entity);

      await service.update('user-1', { password: 'NewPassword123!' });

      expect(user.password_hash).not.toBe('NewPassword123!');
      expect(user.password_hash).not.toBe(oldHash);
      expect(await comparePassword('NewPassword123!', user.password_hash)).toBe(
        true,
      );
      expect(await comparePassword('OldPassword123!', user.password_hash)).toBe(
        false,
      );
      expect(userRepo.save).toHaveBeenCalledWith(user);
    });

    it('keeps the existing password when updating other fields', async () => {
      const oldHash = await hashPassword('OldPassword123!');
      const user = {
        id: 'user-1',
        email: 'john.doe@gmail.com',
        full_name: 'John Doe',
        password_hash: oldHash,
        roles: [],
      } as unknown as UserEntity;
      userRepo.findOne.mockResolvedValue(user);
      userRepo.save.mockImplementation(async (entity: UserEntity) => entity);

      await service.update('user-1', { full_name: 'Updated Name' });

      expect(user.full_name).toBe('Updated Name');
      expect(user.password_hash).toBe(oldHash);
      expect(userRepo.save).toHaveBeenCalledWith(user);
    });
  });
});
