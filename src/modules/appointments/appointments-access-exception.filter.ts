import {
  Catch,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { I18nService } from 'nestjs-i18n';

// Localizes the guard errors of the booking route; the guards throw English defaults.
@Catch(UnauthorizedException, ForbiddenException)
export class AppointmentsAccessExceptionFilter implements ExceptionFilter {
  constructor(private readonly i18n: I18nService) {}

  catch(
    exception: UnauthorizedException | ForbiddenException,
    host: ArgumentsHost,
  ): void {
    const unauthorized = exception instanceof UnauthorizedException;
    const message = this.i18n.t(
      unauthorized
        ? 'errors.appointments.unauthorized'
        : 'errors.appointments.create_forbidden',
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
