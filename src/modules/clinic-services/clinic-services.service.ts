import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import {
  In,
  IsNull,
  type DataSource,
  type EntityManager,
  type Repository,
} from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { ACTIVE_APPOINTMENT_STATUSES } from '../appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import type { CreateClinicServiceDto } from './dto/create-clinic-service.dto.js';
import type { UpdateClinicServiceDto } from './dto/update-clinic-service.dto.js';
import type { ClinicServiceResponseDto } from './dto/clinic-service-response.dto.js';
import type { ClinicServicesQueryDto } from './dto/clinic-services-query.dto.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';

@Injectable()
export class ClinicServicesService {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,
    @InjectRepository(ClinicServiceEntity)
    private readonly clinicServices: Repository<ClinicServiceEntity>,
    @InjectRepository(ClinicAdminEntity)
    private readonly clinicAdmins: Repository<ClinicAdminEntity>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
  ) {}

  async findActiveByClinic(
    clinicId: string,
    { page, limit }: ClinicServicesQueryDto,
    requester?: AuthenticatedUser,
  ): Promise<PaginationResult<ClinicServiceResponseDto>> {
    const clinic = await this.clinics.findOneBy({ id: clinicId });

    if (!clinic || !clinic.is_active) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const canManageInactive = await this.canManageServices(
      clinicId,
      requester,
    );
    const [services, total] = await this.clinicServices.findAndCount({
      where: {
        clinic_id: clinicId,
        ...(!canManageInactive ? { is_active: true } : {}),
        deleted_at: IsNull(),
      },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      items: services.map((service) => this.toResponseDto(service)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async createForClinic(
    clinicId: string,
    dto: CreateClinicServiceDto,
    requester: AuthenticatedUser,
  ): Promise<ClinicServiceResponseDto> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertClinicWriteAccess(manager, clinicId, requester);

      const repository = manager.getRepository(ClinicServiceEntity);
      const service = repository.create({
        clinic_id: clinicId,
        name: dto.name,
        description: dto.description ?? null,
        price: String(dto.price),
        duration_minutes: dto.duration_minutes,
        is_active: dto.is_active ?? true,
      });

      return this.toResponseDto(await repository.save(service));
    });
  }

  async updateForClinic(
    clinicId: string,
    serviceId: string,
    dto: UpdateClinicServiceDto,
    requester: AuthenticatedUser,
  ): Promise<ClinicServiceResponseDto> {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException(
        this.i18n.t('errors.clinic_services.patch_field_required'),
      );
    }

    return this.dataSource.transaction(async (manager) => {
      await this.assertClinicWriteAccess(manager, clinicId, requester);

      const updates: Partial<ClinicServiceEntity> = {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.price !== undefined ? { price: String(dto.price) } : {}),
        ...(dto.duration_minutes !== undefined
          ? { duration_minutes: dto.duration_minutes }
          : {}),
        updated_at: new Date(),
      };
      const repository = manager.getRepository(ClinicServiceEntity);
      const result = await repository.update(
        { id: serviceId, clinic_id: clinicId, deleted_at: IsNull() },
        updates,
      );

      if (!result.affected) {
        throw new NotFoundException(
          this.i18n.t('errors.clinic_services.service_not_found'),
        );
      }

      const updatedService = await repository.findOneBy({
        id: serviceId,
        clinic_id: clinicId,
        deleted_at: IsNull(),
      });

      if (!updatedService) {
        throw new NotFoundException(
          this.i18n.t('errors.clinic_services.service_not_found'),
        );
      }

      return this.toResponseDto(updatedService);
    });
  }

  async deleteForClinic(
    clinicId: string,
    serviceId: string,
    requester: AuthenticatedUser,
  ): Promise<null> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertClinicWriteAccess(manager, clinicId, requester);

      const serviceRepository = manager.getRepository(ClinicServiceEntity);
      const service = await serviceRepository.findOne({
        where: { id: serviceId, clinic_id: clinicId, deleted_at: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!service) {
        throw new NotFoundException(
          this.i18n.t('errors.clinic_services.service_not_found'),
        );
      }

      const hasActiveAppointments = await manager
        .getRepository(AppointmentEntity)
        .exists({
          where: {
            clinic_id: clinicId,
            clinic_service_id: serviceId,
            status: In([...ACTIVE_APPOINTMENT_STATUSES]),
          },
        });

      if (hasActiveAppointments) {
        throw new ConflictException({
          code: 'SERVICE_HAS_ACTIVE_APPOINTMENTS',
          message: this.i18n.t(
            'errors.clinic_services.service_has_active_appointments',
          ),
        });
      }

      const now = new Date();
      const result = await serviceRepository.update(
        { id: serviceId, clinic_id: clinicId, deleted_at: IsNull() },
        { deleted_at: now, updated_at: now },
      );

      if (!result.affected) {
        throw new NotFoundException(
          this.i18n.t('errors.clinic_services.service_not_found'),
        );
      }

      return null;
    });
  }

  private async assertClinicWriteAccess(
    manager: EntityManager,
    clinicId: string,
    requester: AuthenticatedUser,
  ): Promise<void> {
    const clinic = await manager.getRepository(ClinicEntity).findOne({
      where: { id: clinicId },
      lock: { mode: 'pessimistic_read' },
    });

    if (!clinic || !clinic.is_active) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const isAdmin = requester.roles.includes(RoleEnum.ADMIN);
    const isClinicAdmin = requester.roles.includes(RoleEnum.CLINIC_ADMIN);

    if (!isAdmin && !isClinicAdmin) {
      throw new ForbiddenException(
        this.i18n.t('errors.clinic_services.create_forbidden'),
      );
    }

    if (!isAdmin) {
      const assignment = await manager
        .getRepository(ClinicAdminEntity)
        .findOne({
          where: { user_id: requester.sub, clinic_id: clinicId },
          lock: { mode: 'pessimistic_read' },
        });

      if (!assignment) {
        throw new ForbiddenException(
          this.i18n.t('errors.clinic_services.clinic_admin_not_assigned'),
        );
      }
    }
  }

  async findActiveOneByClinic(
    clinicId: string,
    serviceId: string,
    requester?: AuthenticatedUser,
  ): Promise<ClinicServiceResponseDto> {
    const clinic = await this.clinics.findOneBy({ id: clinicId });

    if (!clinic || !clinic.is_active) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const canManageInactive = await this.canManageServices(
      clinicId,
      requester,
    );
    const service = await this.clinicServices.findOneBy({
      id: serviceId,
      clinic_id: clinicId,
      deleted_at: IsNull(),
      ...(!canManageInactive ? { is_active: true } : {}),
    });

    if (!service) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.service_not_found'),
      );
    }

    return this.toResponseDto(service);
  }

  private async canManageServices(
    clinicId: string,
    requester?: AuthenticatedUser,
  ): Promise<boolean> {
    if (requester?.roles.includes(RoleEnum.ADMIN)) {
      return true;
    }

    if (!requester?.roles.includes(RoleEnum.CLINIC_ADMIN)) {
      return false;
    }

    return Boolean(
      await this.clinicAdmins.findOneBy({
        user_id: requester.sub,
        clinic_id: clinicId,
      }),
    );
  }

  private toResponseDto(
    service: ClinicServiceEntity,
  ): ClinicServiceResponseDto {
    return {
      id: service.id,
      clinic_id: service.clinic_id,
      name: service.name,
      description: service.description,
      price: Number(service.price),
      duration_minutes: service.duration_minutes,
      is_active: service.is_active,
      created_at: service.created_at,
      updated_at: service.updated_at,
    };
  }
}
