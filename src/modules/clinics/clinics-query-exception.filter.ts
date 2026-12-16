import { BadRequestException, Catch } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { I18nService } from 'nestjs-i18n';

@Catch(BadRequestException)
export class ClinicsQueryExceptionFilter implements ExceptionFilter {
  constructor(private readonly i18n: I18nService) {}

  catch(exception: BadRequestException, host: ArgumentsHost): void {
    const statusCode = exception.getStatus();

    host
      .switchToHttp()
      .getResponse<Response>()
      .status(statusCode)
      .json({
        statusCode,
        message: this.messageOf(exception),
        error: 'Bad Request',
      });
  }

  private messageOf(exception: BadRequestException): string {
    const body = exception.getResponse();
    const message =
      typeof body === 'string' ? body : (body as { message?: unknown }).message;

    if (typeof message === 'string') {
      return message;
    }

    return this.i18n.t('errors.clinics.invalid_query');
  }
}
