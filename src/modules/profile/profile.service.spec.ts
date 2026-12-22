import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';

import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { ProfileService } from './profile.service.js';

describe('ProfileService', () => {
  let service: ProfileService;

  const userRepositoryMock = {
    findOne: vi.fn(),
    save: vi.fn(),
    createQueryBuilder: vi.fn(),
  };

  const i18nServiceMock = {
    t: vi.fn((key: string) => key),
  };

  const mockUserLookup = (user: Partial<UserEntity> | null) => {
    const getOne = vi.fn().mockResolvedValue(user);
    const queryBuilder = {
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne,
    };
    userRepositoryMock.createQueryBuilder.mockReturnValue(queryBuilder);
    return { queryBuilder, getOne };
  };

  const currentPassword = 'CurrentPassword1';
  const newPassword = 'NewPassword123';

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfileService,
        {
          provide: getRepositoryToken(UserEntity),
          useValue: userRepositoryMock,
        },
        {
          provide: I18nService,
          useValue: i18nServiceMock,
        },
      ],
    }).compile();

    service = module.get<ProfileService>(ProfileService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('changePassword', () => {
    it('rejects when the confirmation password does not match', async () => {
      await expect(
        service.changePassword('user-1', {
          old_password: currentPassword,
          new_password: newPassword,
          confirm_password: 'DifferentPassword123',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(userRepositoryMock.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the user does not exist', async () => {
      mockUserLookup(null);

      await expect(
        service.changePassword('missing-user', {
          old_password: currentPassword,
          new_password: newPassword,
          confirm_password: newPassword,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects an incorrect current password', async () => {
      const passwordHash = await hashPassword(currentPassword);
      mockUserLookup({ id: 'user-1', password_hash: passwordHash });

      await expect(
        service.changePassword('user-1', {
          old_password: 'WrongPassword1',
          new_password: newPassword,
          confirm_password: newPassword,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(userRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('rejects a new password identical to the current password', async () => {
      const passwordHash = await hashPassword(currentPassword);
      mockUserLookup({ id: 'user-1', password_hash: passwordHash });

      await expect(
        service.changePassword('user-1', {
          old_password: currentPassword,
          new_password: currentPassword,
          confirm_password: currentPassword,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(userRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('hashes and persists the new password on success', async () => {
      const passwordHash = await hashPassword(currentPassword);
      const user = { id: 'user-1', password_hash: passwordHash } as UserEntity;
      mockUserLookup(user);
      userRepositoryMock.save.mockImplementation(
        async (entity: UserEntity) => entity,
      );
      userRepositoryMock.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'customer@example.com',
      });

      const result = await service.changePassword('user-1', {
        old_password: currentPassword,
        new_password: newPassword,
        confirm_password: newPassword,
      });

      expect(userRepositoryMock.save).toHaveBeenCalledWith(user);
      expect(user.password_hash).not.toBe(newPassword);
      expect(user.password_hash).not.toBe(passwordHash);
      expect(await comparePassword(currentPassword, user.password_hash)).toBe(
        false,
      );
      expect(await comparePassword(newPassword, user.password_hash)).toBe(true);
      expect(result).not.toHaveProperty('password_hash');
    });
  });
});
