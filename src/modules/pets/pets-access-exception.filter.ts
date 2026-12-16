import {
  Catch,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { I18nService } from 'nestjs-i18n';

@Catch(UnauthorizedException, ForbiddenException)
export class PetsAccessExceptionFilter implements ExceptionFilter {
  constructor(private readonly i18n: I18nService) {}

  catch(
    exception: UnauthorizedException | ForbiddenException,
    host: ArgumentsHost,
  ): void {
    const unauthorized = exception instanceof UnauthorizedException;
    const method = host.switchToHttp().getRequest<Request>().method;
    const forbiddenKey =
      {
        POST: 'errors.pets.registration_forbidden',
        DELETE: 'errors.pets.delete_forbidden',
        PATCH: 'errors.pets.update_forbidden',
      }[method] ?? 'errors.pets.forbidden';

    const message = this.i18n.t(
      unauthorized ? 'errors.pets.unauthorized' : forbiddenKey,
    );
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
