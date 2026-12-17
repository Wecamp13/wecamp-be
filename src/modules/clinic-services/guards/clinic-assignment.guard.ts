import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { RoleEnum } from '../../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../../common/types/request-with-user.type.js';
import { ClinicAdminEntity } from '../../clinic-admins/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';

@Injectable()
export class ClinicAssignmentGuard implements CanActivate {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,
    @InjectRepository(ClinicAdminEntity)
    private readonly clinicAdmins: Repository<ClinicAdminEntity>,
    private readonly i18n: I18nService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const clinicId = request.params.clinicId;
    const roles = request.user.roles ?? [];

    if (roles.includes(RoleEnum.ADMIN)) {
      return true;
    }

    if (!roles.includes(RoleEnum.CLINIC_ADMIN)) {
      throw new ForbiddenException(
        this.i18n.t('errors.clinic_services.create_forbidden'),
      );
    }

    if (typeof clinicId !== 'string' || !isUUID(clinicId)) {
      return true;
    }

    const clinic = await this.clinics.findOneBy({ id: clinicId });

    if (!clinic) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const assignment = await this.clinicAdmins.findOneBy({
      user_id: request.user.sub,
      clinic_id: clinicId,
    });

    if (!assignment) {
      throw new ForbiddenException(
        this.i18n.t('errors.clinic_services.clinic_admin_not_assigned'),
      );
    }

    return true;
  }
}
