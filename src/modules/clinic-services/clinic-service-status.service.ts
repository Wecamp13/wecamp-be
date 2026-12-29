import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource } from 'typeorm';
import type { Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { ACTIVE_APPOINTMENT_STATUSES } from '../appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';

interface ClinicServiceRow {
  id: string;
  clinic_id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  price: string | number;
  duration_minutes: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ClinicServiceStatusResponse {
  id: string;
  clinic_id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

@Injectable()
export class ClinicServiceStatusService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ClinicAdminEntity)
    private readonly clinicAdmins: Repository<ClinicAdminEntity>,
    private readonly i18n: I18nService,
  ) {}

  async updateStatus(
    clinicId: string,
    serviceId: string,
    isActive: boolean,
    user: AuthenticatedUser,
  ): Promise<ClinicServiceStatusResponse> {
    await this.assertClinicAccess(clinicId, user);

    return this.dataSource.transaction(async (manager) => {
      // SCRUM-123 owns the entity/schema. This feature uses the documented
      // table contract and scopes every read and write to both IDs.
      const services = (await manager.query(
        `SELECT id, clinic_id, name, description, symptoms, price,
                duration_minutes, is_active, created_at, updated_at
         FROM clinic_services
         WHERE id = $1 AND clinic_id = $2 AND deleted_at IS NULL
         FOR UPDATE`,
        [serviceId, clinicId],
      )) as ClinicServiceRow[];
      const service = services[0];

      if (!service) {
        throw new NotFoundException(
          this.i18n.t('errors.clinics.service_not_found'),
        );
      }

      if (!isActive) {
        const appointmentRows = (await manager.query(
          `SELECT EXISTS (
             SELECT 1
             FROM appointments
             WHERE clinic_id = $1
               AND clinic_service_id = $2
               AND status = ANY($3::varchar[])
           ) AS has_active_appointments`,
          [clinicId, serviceId, [...ACTIVE_APPOINTMENT_STATUSES]],
        )) as Array<{ has_active_appointments: boolean }>;

        if (appointmentRows[0]?.has_active_appointments) {
          throw new ConflictException({
            code: 'SERVICE_HAS_ACTIVE_APPOINTMENTS',
            message: this.i18n.t(
              'errors.clinics.service_has_active_appointments',
            ),
          });
        }
      }

      const [updatedRows] = (await manager.query(
        `UPDATE clinic_services
         SET is_active = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND clinic_id = $3 AND deleted_at IS NULL
         RETURNING id, clinic_id, name, description, symptoms, price,
                   duration_minutes, is_active, created_at, updated_at`,
        [isActive, serviceId, clinicId],
      )) as [ClinicServiceRow[], number];
      const updated = updatedRows[0];

      if (!updated) {
        throw new NotFoundException(
          this.i18n.t('errors.clinics.service_not_found'),
        );
      }

      return { ...updated, price: Number(updated.price) };
    });
  }

  private async assertClinicAccess(
    clinicId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    if (user.roles.includes(RoleEnum.ADMIN)) {
      return;
    }

    const isAssigned = await this.clinicAdmins.findOne({
      where: { user_id: user.sub, clinic_id: clinicId },
    });

    if (!isAssigned) {
      throw new ForbiddenException(
        this.i18n.t('errors.clinics.service_status_forbidden'),
      );
    }
  }
}
