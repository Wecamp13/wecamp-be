import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import type { RequestWithUser } from '../../../common/types/request-with-user.type.js';

const editableFields = new Set(['instructions', 'issued_at']);

@Injectable()
export class PatchPrescriptionBodyGuard implements CanActivate {
  constructor(private readonly i18n: I18nService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const body: unknown = request.body;

    if (
      body === null ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((field) => !editableFields.has(field))
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.prescriptions.patch_body_invalid'),
      );
    }

    return true;
  }
}
