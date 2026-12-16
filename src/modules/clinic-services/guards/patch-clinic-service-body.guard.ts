import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import type { RequestWithUser } from '../../../common/types/request-with-user.type.js';

const editableFields = new Set([
  'name',
  'description',
  'price',
  'duration_minutes',
  'is_active',
]);

@Injectable()
export class PatchClinicServiceBodyGuard implements CanActivate {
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
        this.i18n.t('errors.clinic_services.patch_body_invalid'),
      );
    }

    return true;
  }
}
