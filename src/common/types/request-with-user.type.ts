import type { Request } from 'express';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  name: string;
  roles: string[];
  jti: string;
  [key: string]: unknown;
}

export interface RequestWithUser extends Request {
  user: AuthenticatedUser;
}

// Used by routes that allow both anonymous and authenticated callers.
export interface RequestWithOptionalUser extends Request {
  user?: AuthenticatedUser;
}
