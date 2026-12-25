import {
  BadRequestException,
  Catch,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { I18nService } from 'nestjs-i18n';

type ClinicsHttpException =
  | BadRequestException
  | UnauthorizedException
  | ForbiddenException;

@Catch(BadRequestException, UnauthorizedException, ForbiddenException)
export class ClinicsAccessExceptionFilter implements ExceptionFilter {
  constructor(private readonly i18n: I18nService) {}

  catch(exception: ClinicsHttpException, host: ArgumentsHost): void {
    if (exception instanceof BadRequestException) {
      this.respond(
        host,
        exception.getStatus(),
        this.validationMessage(exception),
        'Bad Request',
      );
      return;
    }

    if (exception instanceof UnauthorizedException) {
      this.respond(
        host,
        exception.getStatus(),
        this.i18n.t('errors.clinics.unauthorized'),
        'Unauthorized',
      );
      return;
    }

    this.respond(
      host,
      exception.getStatus(),
      this.forbiddenMessage(exception, host),
      'Forbidden',
    );
  }

  // Role failures keep the action-specific 403. A CLINIC_ADMIN updating a
  // clinic they are not assigned to carries update_scope_forbidden instead.
  private forbiddenMessage(
    exception: ForbiddenException,
    host: ArgumentsHost,
  ): string {
    const key = this.forbiddenKey(host);
    if (key === 'errors.clinics.forbidden_update') {
      const scopeMessage = this.i18n.t(
        'errors.clinics.update_scope_forbidden',
      );
      if (this.exceptionMessage(exception) === scopeMessage) {
        return scopeMessage;
      }
    }

    return this.i18n.t(key);
  }

  private exceptionMessage(exception: ForbiddenException): string | undefined {
    const body = exception.getResponse();
    if (typeof body === 'string') {
      return body;
    }

    const message = (body as { message?: unknown }).message;
    return typeof message === 'string' ? message : undefined;
  }

  // POST create keeps forbidden. PATCH profile update keeps forbidden_update.
  // PATCH /:id/status names the status action so a 403 does not reuse either.
  // DELETE names the delete action so a 403 does not reuse the create message.
  // GET /:clinicId/admins names the list action so a 403 does not reuse create.
  // GET /assigned names the assigned list so a 403 does not reuse the admin list.
  // POST /:clinicId/admins names the assign action so a 403 does not reuse create.
  // DELETE /:clinicId/admins/:userId names the remove action so a 403 does not
  // reuse the clinic delete message.
  private forbiddenKey(host: ArgumentsHost): string {
    const request = host.switchToHttp().getRequest<Request>();
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0];

    if (request.method === 'DELETE') {
      return path.includes('/admins/')
        ? 'errors.clinics.forbidden_remove_admin'
        : 'errors.clinics.forbidden_delete';
    }

    if (request.method === 'GET') {
      return path.endsWith('/assigned')
        ? 'errors.clinics.forbidden_assigned'
        : 'errors.clinics.forbidden_admins';
    }

    if (request.method === 'POST' && path.endsWith('/admins')) {
      return 'errors.clinics.forbidden_assign_admin';
    }

    if (request.method !== 'PATCH') {
      return 'errors.clinics.forbidden';
    }

    if (path.includes('/services/')) {
      return 'errors.clinics.service_status_forbidden';
    }

    return path.endsWith('/status')
      ? 'errors.clinics.forbidden_status'
      : 'errors.clinics.forbidden_update';
  }

  // Body failures on POST and PATCH stay on this filter. The controller query
  // filter replaces every non-string 400 with the pagination message.
  private validationMessage(exception: BadRequestException): string {
    const body = exception.getResponse();
    const message =
      typeof body === 'string'
        ? body
        : (body as { message?: unknown }).message;
    const parts = Array.isArray(message)
      ? message.filter((item): item is string => typeof item === 'string')
      : typeof message === 'string'
        ? [message]
        : [];
    const translated = [
      ...new Set(parts.map((item) => this.translate(item))),
    ];

    if (translated.length === 1) {
      return translated[0] ?? this.i18n.t('errors.clinics.invalid_body');
    }

    if (translated.length > 1) {
      return translated.join(' ');
    }

    return this.i18n.t('errors.clinics.invalid_body');
  }

  private translate(raw: string): string {
    const separator = raw.indexOf('|');
    if (separator <= 0) {
      return raw;
    }

    const key = raw.slice(0, separator);
    if (!key.startsWith('errors.')) {
      return raw;
    }

    return this.i18n.t(key);
  }

  private respond(
    host: ArgumentsHost,
    statusCode: number,
    message: string,
    error: string,
  ): void {
    host.switchToHttp().getResponse<Response>().status(statusCode).json({
      statusCode,
      message,
      error,
    });
  }
}
