import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Redis } from 'ioredis';
import type { JwtPayload } from '../auth/strategies/auth.strategy.js';
import type {
  AuthenticatedUser,
  RequestWithOptionalUser,
} from '../../common/types/request-with-user.type.js';

@Injectable()
export class ClinicsAuthReader {
  constructor(
    private readonly jwt: JwtService,
    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,
  ) {}

  // @Public() skips JwtAuthGuard, so this route never receives request.user.
  // A bearer token is checked here when one is sent. Missing, invalid, expired,
  // or revoked tokens stay anonymous and do not produce 401.
  async read(
    request: RequestWithOptionalUser,
  ): Promise<AuthenticatedUser | undefined> {
    const token = this.bearerToken(request);
    if (!token) {
      return undefined;
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return undefined;
    }

    if (!payload?.sub || !payload.jti || !Array.isArray(payload.roles)) {
      return undefined;
    }

    const revoked = await this.redis.get(`blacklist:jti:${payload.jti}`);
    if (revoked) {
      return undefined;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name,
      roles: payload.roles,
      jti: payload.jti,
    };
  }

  private bearerToken(request: RequestWithOptionalUser): string | undefined {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      return undefined;
    }

    const token = header.split(' ')[1];
    return token || undefined;
  }
}
