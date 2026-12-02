import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { UsersModule } from '../users/users.module.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserTokenEntity } from './entities/auth.entity.js';
import { JwtModule } from '@nestjs/jwt';
import { JwtStrategy } from './strategies/auth.strategy.js';
import { PassportModule } from '@nestjs/passport';
import { RedisModule } from '../redis/redis.module.js';
import { ConfigService } from '@nestjs/config';
import { UserEntity } from '../users/entities/user.entity.js';
import { JwtAuthGuard } from './guards/auth.guard.js';
import { APP_GUARD } from '@nestjs/core';
import { RolesGuard } from './guards/roles.guard.js';
import { OAuthAccountEntity } from './entities/oauth-account.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { GoogleStrategy } from './strategies/google.strategy.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import type { StringValue } from 'ms';

@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([
      UserTokenEntity,
      UserEntity,
      RoleEntity,
      OAuthAccountEntity,
    ]),
    PassportModule.register({
      defaultStrategy: 'jwt',
    }),
    RedisModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.getOrThrow<string>(
            'JWT_EXPIRES_IN',
          ) as StringValue,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    JwtAuthGuard,
    GoogleStrategy,
    GoogleAuthGuard,
    {
      provide: APP_GUARD,
      useExisting: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
  exports: [JwtModule, JwtAuthGuard, PassportModule],
})
export class AuthModule {}
