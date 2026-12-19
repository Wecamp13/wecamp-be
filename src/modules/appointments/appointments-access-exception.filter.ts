import {
  Catch,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { I18nContext } from 'nestjs-i18n';

/**
 * Localizes the guard errors of one appointment route; the guards throw English
 * defaults. Each route passes its own 403 message key, because what the caller
 * was refused (booking, viewing, approving...) depends on the route, not on the
 * HTTP method. The appointment services report out-of-scope rows as 404 and
 * invalid transitions as 409, so a 403 here always comes from RolesGuard.
 */
@Catch(UnauthorizedException, ForbiddenException)
export class AppointmentsAccessExceptionFilter implements ExceptionFilter {
  constructor(private readonly forbiddenKey: string) {}

  catch(
    exception: UnauthorizedException | ForbiddenException,
    host: ArgumentsHost,
  ): void {
    const unauthorized = exception instanceof UnauthorizedException;
    const key = unauthorized
      ? 'errors.appointments.unauthorized'
      : this.forbiddenKey;
    const message = I18nContext.current(host)?.t(key) ?? key;
    const statusCode = exception.getStatus();

    host
      .switchToHttp()
      .getResponse<Response>()
      .status(statusCode)
      .json({
        statusCode,
        message,
        error: unauthorized ? 'Unauthorized' : 'Forbidden',
      });
  }
}
