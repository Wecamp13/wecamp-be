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
  ) {}

  async login(loginDto: LoginDto) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .leftJoinAndSelect('user.role', 'role')
      .where('user.email = :email', {
        email: loginDto.email.toLowerCase().trim(),
      })
      .getOne();

    if (
      !user?.password_hash ||
      !(await comparePassword(loginDto.password, user.password_hash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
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
      throw new BadRequestException('The passwords do not match');
    }

    const normalizedEmail = email.toLowerCase().trim();

    const exist = await this.userRepo.findOne({
      where: { email: normalizedEmail },
    });
    if (exist) {
      throw new ConflictException('This email is already in use');
    }

    const role = await this.roleRepo.findOne({
      where: { name: roleName },
    });
    if (!role) {
      throw new BadRequestException('The selected role does not exist');
    }

    const password_hash = await hashPassword(password);

    const item = this.userRepo.create({
      ...otherData,
      email: normalizedEmail,
      password_hash,
      role,
    });

    const { password_hash: _passwordHash, ...result } =
      await this.userRepo.save(item);

    return result;
  }

  async refresh(refreshDto: RefreshDto) {
    const { refresh_token } = refreshDto;

    // 1. verify signature + expires
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refresh_token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // 2. match token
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
        throw new UnauthorizedException('Invalid refresh token');
      }

      if (storedToken.revoked_at) {
        throw new UnauthorizedException('Refresh token has been revoked');
      }

      if (storedToken.expires_at.getTime() <= Date.now()) {
        throw new UnauthorizedException('Refresh token has expired');
      }

      const user = await manager.findOne(UserEntity, {
        where: { id: storedToken.user_id },
        relations: { role: true },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      // 3. new token - store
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

    // 1. verify token + expires
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refresh_token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // 2. revoke instead of delete
    await this.tokenRepo.update(
      {
        user_id: payload.sub,
        token_hash: hashToken(refresh_token),
        revoked_at: IsNull(),
      },
      { revoked_at: new Date() },
    );

    // 3. blacklist by redis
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
    const { provider, provider_account_id, email, name } = profile;

    if (!email) {
      throw new UnauthorizedException(
        'Email is not provided by OAuth provider',
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 1. find OAuth acc
    const oauthAccount = await this.oauthAccountRepo.findOne({
      where: {
        provider,
        provider_account_id,
      },
      relations: {
        user: {
          role: true,
        },
      },
    });

    // 2. OAuth account existed
    if (oauthAccount) {
      return this.createLoginSession(oauthAccount.user);
    }

    // 3. OAuth account not existed -> find user by email
    let user = await this.userRepo.findOne({
      where: {
        email: normalizedEmail,
      },
      relations: {
        role: true,
      },
    });

    // 4. user not existed -> create user
    if (!user) {
      const role = await this.roleRepo.findOne({
        where: { name: RoleEnum.CUSTOMER },
      });
      if (!role) {
        throw new BadRequestException('Default role is not configured');
      }

      user = this.userRepo.create({
        email: normalizedEmail,
        full_name: name ?? normalizedEmail.split('@')[0],
        phone: null,
        avatar_url: null,
        role,
        password_hash: await hashPassword(randomUUID()),
      });

      user = await this.userRepo.save(user);
    }

    // 5. link OAuth account to user
    const account = this.oauthAccountRepo.create({
      user_id: user.id,
      provider,
      provider_account_id,
      user,
    });

    await this.oauthAccountRepo.save(account);

    // 6. gen JWT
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
    const role = user.role?.name;

    if (!role) {
      throw new UnauthorizedException('User role is not configured');
    }

    return {
      sub: user.id,
      email: user.email,
      role,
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
        'Refresh token is missing an expiration',
      );
    }

    return new Date(decoded.exp * 1000);
  }
}
