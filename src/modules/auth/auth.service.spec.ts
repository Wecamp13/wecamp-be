import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Redis } from 'ioredis';
import { createHash } from 'node:crypto';
import type { Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { AuthService } from './auth.service.js';
import { UserTokenEntity } from './entities/auth.entity.js';
import { OAuthAccountEntity } from './entities/oauth-account.entity.js';
import { I18nService } from 'nestjs-i18n';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('AuthService', () => {
  let service: AuthService;

  const userRepo = {
    createQueryBuilder: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
  };

  const tokenRepo = {
    create: vi.fn(),
    save: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    manager: {
      transaction: vi.fn(),
    },
  };

  const oauthAccountRepo = {
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
  };

  const roleRepo = {
    findOne: vi.fn(),
  };

  const redis = {
    set: vi.fn(),
  };

  const jwtService = {
    signAsync: vi.fn(),
    verifyAsync: vi.fn(),
    decode: vi.fn(),
  };

  const config: Record<string, string> = {
    JWT_SECRET: 'access-secret',
    JWT_REFRESH_SECRET: 'refresh-secret',
    JWT_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  };

  const configService = {
    getOrThrow: vi.fn((key: string) => config[key]),
  };

  const manager = {
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
  };

  const i18nService = {
    t: vi.fn((key: string) => key),
  };

  const refreshDto = {
    refresh_token: 'raw-refresh-token',
    user_agent: 'test-agent',
    ip_address: '127.0.0.1',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    tokenRepo.manager.transaction.mockImplementation(
      async (callback: (entityManager: typeof manager) => unknown) =>
        callback(manager),
    );

    manager.create.mockImplementation(
      (_entity: unknown, data: Partial<UserTokenEntity>) => data,
    );

    service = new AuthService(
      userRepo as unknown as Repository<UserEntity>,
      tokenRepo as unknown as Repository<UserTokenEntity>,
      oauthAccountRepo as unknown as Repository<OAuthAccountEntity>,
      roleRepo as unknown as Repository<RoleEntity>,
      redis as unknown as Redis,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      i18nService as unknown as I18nService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('stores only the hashed refresh token when creating a login session', async () => {
    const user = {
      id: 'user-1',
      email: 'customer@example.com',
      full_name: 'Demo Customer',
      is_active: true,
      roles: [{ name: RoleEnum.CUSTOMER }],
    } as UserEntity;

    jwtService.signAsync
      .mockResolvedValueOnce('access-token')
      .mockResolvedValueOnce('refresh-token');
    jwtService.decode.mockReturnValue({ exp: 2_000_000_000 });
    tokenRepo.create.mockImplementation(
      (data: Partial<UserTokenEntity>) => data,
    );
    tokenRepo.save.mockResolvedValue(undefined);

    const result = await service.createLoginSession(user);

    expect(tokenRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        token_hash: sha256('refresh-token'),
        expires_at: new Date(2_000_000_000 * 1000),
      }),
    );
    expect(tokenRepo.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ refresh_token: 'refresh-token' }),
    );
    expect(result.user).not.toHaveProperty('password_hash');
    expect(result.access_token).toBe('access-token');
    expect(result.refresh_token).toBe('refresh-token');
  });

  it('rotates the refresh token and revokes the previous one', async () => {
    const storedToken = {
      id: 'token-1',
      user_id: 'user-1',
      token_hash: sha256(refreshDto.refresh_token),
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: null,
    } as UserTokenEntity;

    const user = {
      id: 'user-1',
      email: 'customer@example.com',
      full_name: 'Demo Customer',
      is_active: true,
      roles: [{ name: RoleEnum.CUSTOMER }],
    } as UserEntity;

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'customer@example.com',
      role: RoleEnum.CUSTOMER,
      name: 'Demo Customer',
      jti: 'old-jti',
    });
    manager.findOne.mockImplementation(async (entity: unknown) => {
      if (entity === UserTokenEntity) {
        return storedToken;
      }
      if (entity === UserEntity) {
        return user;
      }
      return null;
    });
    jwtService.signAsync
      .mockResolvedValueOnce('new-access-token')
      .mockResolvedValueOnce('new-refresh-token');
    jwtService.decode.mockReturnValue({ exp: 2_000_000_000 });
    manager.save.mockResolvedValue(undefined);

    const result = await service.refresh(refreshDto);

    expect(manager.findOne).toHaveBeenNthCalledWith(
      1,
      UserTokenEntity,
      expect.objectContaining({
        where: {
          user_id: 'user-1',
          token_hash: sha256(refreshDto.refresh_token),
        },
        lock: { mode: 'pessimistic_write' },
      }),
    );
    expect(storedToken.revoked_at).toBeInstanceOf(Date);
    expect(manager.save).toHaveBeenCalledWith(storedToken);
    expect(manager.create).toHaveBeenCalledWith(
      UserTokenEntity,
      expect.objectContaining({
        user_id: 'user-1',
        token_hash: sha256('new-refresh-token'),
        expires_at: new Date(2_000_000_000 * 1000),
      }),
    );
    expect(result).toEqual({
      access_token: 'new-access-token',
      refresh_token: 'new-refresh-token',
    });
  });

  it('rejects a revoked refresh token', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      jti: 'old-jti',
    });
    manager.findOne.mockResolvedValueOnce({
      id: 'token-1',
      user_id: 'user-1',
      token_hash: sha256(refreshDto.refresh_token),
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: new Date(),
    } as UserTokenEntity);

    await expect(service.refresh(refreshDto)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an expired refresh token', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      jti: 'old-jti',
    });
    manager.findOne.mockResolvedValueOnce({
      id: 'token-1',
      user_id: 'user-1',
      token_hash: sha256(refreshDto.refresh_token),
      expires_at: new Date(Date.now() - 1_000),
      revoked_at: null,
    } as UserTokenEntity);

    await expect(service.refresh(refreshDto)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('revokes the refresh token on logout instead of deleting it', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      jti: 'access-jti',
    });
    jwtService.decode.mockReturnValue({
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: 'access-jti',
    });
    tokenRepo.update.mockResolvedValue({ affected: 1 });
    redis.set.mockResolvedValue('OK');

    const result = await service.logout(refreshDto, 'access-token');

    expect(result).toBe('Logged out');
    expect(tokenRepo.update).toHaveBeenCalledWith(
      {
        user_id: 'user-1',
        token_hash: sha256(refreshDto.refresh_token),
        revoked_at: expect.anything(),
      },
      { revoked_at: expect.any(Date) },
    );
    expect(tokenRepo.delete).not.toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledWith(
      'blacklist:jti:access-jti',
      'revoked',
      'EX',
      expect.any(Number),
    );
  });
});
