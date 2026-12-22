import { Brackets } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import type { AppointmentEntity } from './entities/appointment.entity.js';

export type AppointmentViewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;

/**
 * Limits a query to the appointments the viewer may see. Call it right after
 * createQueryBuilder, before any filter, so a filter can only narrow the scope.
 * Add later conditions with andWhere only: a later where() replaces every
 * condition, the scope included. What each role sees:
 * - ADMIN sees every appointment.
 * - CUSTOMER sees the appointments they requested.
 * - CLINIC_ADMIN sees the appointments of the clinics assigned to them in clinic_admins.
 * An account holding both CUSTOMER and CLINIC_ADMIN sees both sets. Any other
 * account sees nothing, so a missing role never widens the scope.
 */
export function applyAppointmentScope(
  qb: SelectQueryBuilder<AppointmentEntity>,
  viewer: AppointmentViewer,
  alias = qb.alias,
): SelectQueryBuilder<AppointmentEntity> {
  const roles = viewer.roles ?? [];
  if (roles.includes(RoleEnum.ADMIN)) return qb;

  const conditions: string[] = [];
  if (viewer.sub && roles.includes(RoleEnum.CUSTOMER)) {
    conditions.push(`${alias}.requested_by = :scopeUserId`);
  }
  if (viewer.sub && roles.includes(RoleEnum.CLINIC_ADMIN)) {
    const assignedClinics = qb
      .subQuery()
      .select('scope_clinic_admin.clinic_id')
      .from(ClinicAdminEntity, 'scope_clinic_admin')
      .where('scope_clinic_admin.user_id = :scopeUserId')
      .getQuery();
    conditions.push(`${alias}.clinic_id IN ${assignedClinics}`);
  }

  if (conditions.length === 0) return qb.andWhere('1 = 0');

  return qb.andWhere(
    new Brackets((scope) => {
      for (const condition of conditions) scope.orWhere(condition);
    }),
    { scopeUserId: viewer.sub },
  );
}
