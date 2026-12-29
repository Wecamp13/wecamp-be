import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { SelectQueryBuilder } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import type { QueryVaccinationDto } from './dto/query-vaccination.dto.js';
import type { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import { VaccinationSource } from './enums/vaccination-source.enum.js';

export type VaccinationViewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;
const requiredRole = {
  mine: RoleEnum.CUSTOMER,
  clinic: RoleEnum.CLINIC_ADMIN,
  all: RoleEnum.ADMIN,
};

export function resolveVaccinationRole(
  viewer: VaccinationViewer,
  scope: QueryVaccinationDto['scope'],
  i18n: I18nService,
): RoleEnum {
  const roles = new Set(viewer.roles);
  if (!viewer.sub || !roles.size || (scope && !roles.has(requiredRole[scope])))
    throw new ForbiddenException(i18n.t('errors.auth.forbidden'));
  if (!scope && roles.size > 1)
    throw new BadRequestException(
      i18n.t('validation.vaccinations.scope_required'),
    );
  const role = scope
    ? requiredRole[scope]
    : Object.values(requiredRole).find((candidate) => roles.has(candidate));
  if (!role) throw new ForbiddenException(i18n.t('errors.auth.forbidden'));
  return role;
}

export function applyVaccinationScope(
  qb: SelectQueryBuilder<VaccinationRecordEntity>,
  viewer: VaccinationViewer,
  scope: QueryVaccinationDto['scope'],
  i18n: I18nService,
): RoleEnum {
  const role = resolveVaccinationRole(viewer, scope, i18n);
  // Keep history of archived pets for administrators, never deleted vaccinations.
  qb.andWhere('v.deleted_at IS NULL');
  switch (role) {
    case RoleEnum.ADMIN:
      return RoleEnum.ADMIN;
    case RoleEnum.CUSTOMER:
      qb.andWhere('pet.owner_user_id = :viewerId AND pet.deleted_at IS NULL', {
        viewerId: viewer.sub,
      });
      return RoleEnum.CUSTOMER;
    case RoleEnum.CLINIC_ADMIN: {
      const clinics = qb
        .subQuery()
        .select('ca.clinic_id')
        .from(ClinicAdminEntity, 'ca')
        .where('ca.user_id = :viewerId')
        .getQuery();
      qb.andWhere('v.recorded_by_clinic_id IN ' + clinics, {
        viewerId: viewer.sub,
      });
      return RoleEnum.CLINIC_ADMIN;
    }
    default:
      throw new ForbiddenException(i18n.t('errors.auth.forbidden'));
  }
}

// Apply these conditions only after restricting records to the viewer's scope.
export function vaccinationWriteCriteria(role: RoleEnum, userId: string) {
  switch (role) {
    case RoleEnum.ADMIN:
      return {};
    case RoleEnum.CLINIC_ADMIN:
      return { source: VaccinationSource.CLINIC_RECORDED };
    case RoleEnum.CUSTOMER:
      return {
        source: VaccinationSource.SELF_REPORTED,
        created_by_user_id: userId,
      };
  }
}

export function vaccinationPermissions(
  role: RoleEnum,
  userId: string,
  record: Pick<
    VaccinationRecordEntity,
    'source' | 'created_by_user_id' | 'pet' | 'recorded_by_clinic'
  >,
) {
  const criteria = vaccinationWriteCriteria(role, userId);
  const allowed =
    (!criteria.source || record.source === criteria.source) &&
    (!criteria.created_by_user_id ||
      record.created_by_user_id === criteria.created_by_user_id);
  const clinic = record.recorded_by_clinic;
  const canEdit =
    allowed &&
    (role !== RoleEnum.CLINIC_ADMIN ||
      (!record.pet.deleted_at &&
        clinic?.is_active === true &&
        !clinic.deleted_at));
  return { can_edit: canEdit, can_delete: allowed };
}
