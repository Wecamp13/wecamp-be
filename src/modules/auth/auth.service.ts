import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import type { StringValue } from 'ms';
import { Redis } from 'ioredis';
import { IsNull, Repository } from 'typeorm';
import { I18nService } from 'nestjs-i18n';
import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { UserTokenEntity } from './entities/auth.entity.js';
import { OAuthAccountEntity } from './entities/oauth-account.entity.js';
import { JwtPayload } from './strategies/auth.strategy.js';
import { hashToken } from '../../common/utils/token.util.js';

export interface OAuthProfile {
  provider: string;
  provider_account_id: string;
  email?: string;
  name?: string;
  avatar?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    @InjectRepository(UserTokenEntity)
    private readonly tokenRepo: Repository<UserTokenEntity>,

    @InjectRepository(OAuthAccountEntity)
    private readonly oauthAccountRepo: Repository<OAuthAccountEntity>,

    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,

    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,

    private readonly jwtService: JwtService,

    private readonly configService: ConfigService,

    private readonly i18n: I18nService,
  ) {}

  async login(loginDto: LoginDto) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .leftJoinAndSelect('user.roles', 'role')
      .where('user.email = :email', {
        email: loginDto.email.toLowerCase().trim(),
      })
      .getOne();

    if (
      !user?.password_hash ||
      !(await comparePassword(loginDto.password, user.password_hash))
    ) {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.invalid_credentials'),
      );
    }

    if (!user.is_active) {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.account_inactive'),
      );
    }

    return this.createLoginSession(user);
  }

  async generateTokens(
    payload: JwtPayload,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const accessSecret = this.configService.getOrThrow<string>('JWT_SECRET');

    const refreshSecret =
      this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');

    const accessExpiresIn = this.configService.getOrThrow<string>(
      'JWT_EXPIRES_IN',
    ) as StringValue;

    const refreshExpiresIn = this.configService.getOrThrow<string>(
      'JWT_REFRESH_EXPIRES_IN',
    ) as StringValue;

    const [access_token, refresh_token] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: accessSecret,
        expiresIn: accessExpiresIn,
      }),
      this.jwtService.signAsync(payload, {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn,
      }),
    ]);

    return { access_token, refresh_token };
  }

  async register(registerDto: RegisterDto) {
    const {
      email,
      password,
      confirm_password,
      role: roleName,
      ...otherData
    } = registerDto;

    if (password !== confirm_password) {
      throw new BadRequestException(
        this.i18n.t('errors.auth.passwords_do_not_match'),
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    const exist = await this.userRepo.findOne({
      where: { email: normalizedEmail },
    });

    if (exist) {
      throw new ConflictException(
        this.i18n.t('errors.auth.email_already_exists'),
      );
    }

    // const role = await this.roleRepo.findOne({
    //   where: { name: roleName },
    // });

    // if (!role) {
    //   throw new BadRequestException('The selected role does not exist');
    // }

    const role = await this.roleRepo.findOne({
      where: { name: RoleEnum.CUSTOMER },
    });

    if (!role) {
      throw new InternalServerErrorException(
        this.i18n.t('errors.auth.default_role_not_configured'),
      );
    }

    const password_hash = await hashPassword(password);

    const item = this.userRepo.create({
      ...otherData,
      email: normalizedEmail,
      password_hash,
      roles: [role],
    });

    const saved = await this.userRepo.save(item);

    return this.toSafeUser(saved);
  }

  async refresh(refreshDto: RefreshDto) {
    const { refresh_token } = refreshDto;

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refresh_token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.invalid_or_expired_refresh_token'),
      );
    }

    const tokenHash = hashToken(refresh_token);

    return this.tokenRepo.manager.transaction(async (manager) => {
      const storedToken = await manager.findOne(UserTokenEntity, {
        where: {
          user_id: payload.sub,
          token_hash: tokenHash,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!storedToken) {
        throw new UnauthorizedException(
          this.i18n.t('errors.auth.invalid_refresh_token'),
        );
      }

      if (storedToken.revoked_at) {
        throw new UnauthorizedException(
          this.i18n.t('errors.auth.refresh_token_revoked'),
        );
      }

      if (storedToken.expires_at.getTime() <= Date.now()) {
        throw new UnauthorizedException(
          this.i18n.t('errors.auth.refresh_token_expired'),
        );
      }

      const user = await manager.findOne(UserEntity, {
        where: { id: storedToken.user_id },
        relations: { roles: true },
      });

      if (!user || !user.is_active) {
        throw new UnauthorizedException(
          this.i18n.t('errors.auth.user_not_found_or_inactive'),
        );
      }

      const tokens = await this.generateTokens(this.buildJwtPayload(user));

      storedToken.revoked_at = new Date();
      await manager.save(storedToken);

      const rotatedToken = manager.create(UserTokenEntity, {
        user_id: user.id,
        token_hash: hashToken(tokens.refresh_token),
        expires_at: this.getRefreshTokenExpiresAt(tokens.refresh_token),
        user,
      });

      await manager.save(rotatedToken);

      return tokens;
    });
  }

  async logout(logoutDto: LogoutDto, access_token?: string) {
    const { refresh_token } = logoutDto;

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refresh_token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.invalid_or_expired_refresh_token'),
      );
    }

    await this.tokenRepo.update(
      {
        user_id: payload.sub,
        token_hash: hashToken(refresh_token),
        revoked_at: IsNull(),
      },
      { revoked_at: new Date() },
    );

    if (access_token) {
      const decoded = this.jwtService.decode<{
        exp?: number;
        jti?: string;
      }>(access_token);

      if (decoded?.exp) {
        const currentTime = Math.floor(Date.now() / 1000);
        const ttl = decoded.exp - currentTime;

        if (ttl > 0) {
          const blacklistKey = decoded.jti
            ? `blacklist:jti:${decoded.jti}`
            : `blacklist:token:${access_token}`;

          await this.redis.set(blacklistKey, 'revoked', 'EX', ttl);
        }
      }
    }

    return 'Logged out';
  }

  async oauthLogin(profile: OAuthProfile) {
    const { provider, provider_account_id, email, name, avatar } = profile;

    if (!email) {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.oauth_email_missing'),
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 1. Find existing OAuth account.
    const oauthAccount = await this.oauthAccountRepo.findOne({
      where: {
        provider,
        provider_account_id,
      },
      relations: {
        user: {
          roles: true,
        },
      },
    });

    if (oauthAccount) {
      if (!oauthAccount.user.is_active) {
        throw new UnauthorizedException(
          this.i18n.t('errors.auth.account_inactive'),
        );
      }

      return this.createLoginSession(oauthAccount.user);
    }

    // 2. Find existing user by email.
    let user = await this.userRepo.findOne({
      where: {
        email: normalizedEmail,
      },
      relations: {
        roles: true,
      },
    });

    // 3. Create new user if necessary.
    if (!user) {
      const role = await this.roleRepo.findOne({
        where: { name: RoleEnum.CUSTOMER },
      });

      if (!role) {
        throw new BadRequestException(
          this.i18n.t('errors.auth.default_role_not_configured'),
        );
      }

      user = this.userRepo.create({
        email: normalizedEmail,
        full_name: name ?? normalizedEmail.split('@')[0],
        phone: null,
        avatar_url: avatar ?? null,
        roles: [role],
        password_hash: await hashPassword(randomUUID()),
      });

      user = await this.userRepo.save(user);
    } else if (!user.is_active) {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.account_inactive'),
      );
    }

    // 4. Link OAuth account to user.
    const account = this.oauthAccountRepo.create({
      user_id: user.id,
      provider,
      provider_account_id,
      user,
    });

    await this.oauthAccountRepo.save(account);

    // 5. Generate JWT.
    return this.createLoginSession(user);
  }

  async createLoginSession(user: UserEntity) {
    const tokens = await this.generateTokens(this.buildJwtPayload(user));

    const userToken = this.tokenRepo.create({
      user_id: user.id,
      token_hash: hashToken(tokens.refresh_token),
      expires_at: this.getRefreshTokenExpiresAt(tokens.refresh_token),
      user,
    });

    await this.tokenRepo.save(userToken);

    return {
      ...tokens,
      user: this.toSafeUser(user),
    };
  }

  private buildJwtPayload(user: UserEntity): JwtPayload {
    const roles = user.roles?.map((role) => role.name);

    if (!roles?.length) {
      throw new UnauthorizedException(
        this.i18n.t('errors.auth.user_roles_not_configured'),
      );
    }

    return {
      sub: user.id,
      email: user.email,
      roles,
      name: user.full_name,
      jti: randomUUID(),
    };
  }

  private toSafeUser(user: UserEntity): Omit<UserEntity, 'password_hash'> {
    const { password_hash: _passwordHash, ...safeUser } = user;
    return safeUser;
  }

  private getRefreshTokenExpiresAt(refreshToken: string): Date {
    const decoded = this.jwtService.decode<{ exp?: number }>(refreshToken);

    if (!decoded?.exp) {
      throw new InternalServerErrorException(
        this.i18n.t('errors.auth.refresh_token_expiration_missing'),
      );
    }

    return new Date(decoded.exp * 1000);
  }
}
