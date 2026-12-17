import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { In, QueryFailedError } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { UserEntity } from '../users/entities/user.entity.js';
import type { CreateClinicDto } from './dto/create-clinic.dto.js';
import type { UpdateClinicDto } from './dto/update-clinic.dto.js';
import type { UpdateClinicStatusDto } from './dto/update-clinic-status.dto.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import type { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';
import { ClinicAdminEntity } from './entities/clinic-admin.entity.js';
import { ClinicEntity } from './entities/clinic.entity.js';

const CLINIC_SORT_FIELDS = ['name', 'city', 'created_at'];

@Injectable()
export class ClinicsService {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,
    private readonly i18n: I18nService,
  ) {}

  async findAll(
    query: ClinicListQueryDto,
    user?: AuthenticatedUser,
  ): Promise<PaginationResult<ClinicListItemDto>> {
    const page = Number(query.page);
    const limit = Number(query.limit);
    const sortBy = query.sort_by || 'created_at';
    const sortOrder = (query.sort_order || 'DESC').toUpperCase();

    if (!CLINIC_SORT_FIELDS.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_sort_field'),
      );
    }

    if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_sort_order'),
      );
    }

    const qb = this.clinics.createQueryBuilder('clinic');
    const includeInactive = user?.roles?.includes(RoleEnum.ADMIN) === true;

    // Anonymous, CUSTOMER, and CLINIC_ADMIN callers only see active clinics.
    if (!includeInactive) {
      qb.andWhere('clinic.is_active = :isActive', { isActive: true });
    }

    // Soft-deleted rows stay hidden for every role, including ADMIN.
    qb.andWhere('clinic.deleted_at IS NULL');

    if (query.name) {
      qb.andWhere('clinic.name ILIKE :name', { name: `%${query.name}%` });
    }

    if (query.city) {
      qb.andWhere('clinic.city ILIKE :city', { city: `%${query.city}%` });
    }

    qb.orderBy(`clinic.${sortBy}`, sortOrder);

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items: items.map((clinic) => this.toListItem(clinic)),
        meta: {
          total: items.length,
          page: 1,
          limit,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((clinic) => this.toListItem(clinic)),
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async create(dto: CreateClinicDto): Promise<ClinicListItemDto> {
    const clinicAdminIds = dto.clinic_admin_ids ?? [];

    try {
      const saved = await this.clinics.manager.transaction(async (manager) => {
        if (clinicAdminIds.length > 0) {
          await this.validateClinicAdmins(manager, clinicAdminIds);
        }

        const clinicRepo = manager.getRepository(ClinicEntity);
        const savedClinic = await clinicRepo.save(
          clinicRepo.create({
            name: dto.name,
            description: dto.description ?? null,
            phone: dto.phone ?? null,
            email: dto.email ?? null,
            address: dto.address ?? null,
            city: dto.city ?? null,
            latitude: this.toCoordinate(dto.latitude),
            longitude: this.toCoordinate(dto.longitude),
            logo_url: dto.logo_url ?? null,
          }),
        );

        if (clinicAdminIds.length > 0) {
          const clinicAdminRepo = manager.getRepository(ClinicAdminEntity);
          const clinicAdmins = clinicAdminIds.map((userId) =>
            clinicAdminRepo.create({
              user_id: userId,
              clinic_id: savedClinic.id,
            }),
          );

          await clinicAdminRepo.save(clinicAdmins);
        }

        return savedClinic;
      });

      return this.toListItem(saved);
    } catch (error) {
      this.rethrowConstraintViolation(error);
      throw error;
    }
  }

  private async validateClinicAdmins(
    manager: EntityManager,
    clinicAdminIds: string[],
  ): Promise<void> {
    if (new Set(clinicAdminIds).size !== clinicAdminIds.length) {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.duplicate_clinic_admin_ids'),
      );
    }

    const users = await manager.getRepository(UserEntity).find({
      where: { id: In(clinicAdminIds) },
      relations: { roles: true },
    });
    const usersById = new Map(users.map((user) => [user.id, user]));

    if (clinicAdminIds.some((id) => !usersById.has(id))) {
      throw new NotFoundException(
        this.i18n.t('errors.clinics.clinic_admin_not_found'),
      );
    }

    const hasInvalidRole = clinicAdminIds.some((id) => {
      const user = usersById.get(id);
      return !user?.roles?.some((role) => role.name === RoleEnum.CLINIC_ADMIN);
    });

    if (hasInvalidRole) {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.clinic_admin_role_invalid'),
      );
    }

    const existingAssignments = await manager
      .getRepository(ClinicAdminEntity)
      .find({
        where: { user_id: In(clinicAdminIds) },
      });

    if (existingAssignments.length > 0) {
      throw new ConflictException(
        this.i18n.t('errors.clinics.clinic_admin_already_assigned'),
      );
    }
  }

  private rethrowConstraintViolation(error: unknown): void {
    if (!(error instanceof QueryFailedError)) {
      return;
    }

    const code = (error.driverError as { code?: string } | undefined)?.code;

    if (code === '23505') {
      throw new ConflictException(
        this.i18n.t('errors.clinics.clinic_admin_already_assigned'),
      );
    }

    if (code === '23503') {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_clinic_admin_ids'),
      );
    }
  }

  async update(id: string, dto: UpdateClinicDto): Promise<ClinicListItemDto> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    const saved = await this.clinics.save(
      Object.assign({}, clinic, this.profilePatch(dto)),
    );

    return this.toListItem(saved);
  }

  async updateStatus(
    id: string,
    dto: UpdateClinicStatusDto,
  ): Promise<ClinicListItemDto> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    const saved = await this.clinics.save(
      Object.assign({}, clinic, { is_active: dto.is_active }),
    );

    return this.toListItem(saved);
  }

  async findOne(
    id: string,
    user?: AuthenticatedUser,
  ): Promise<ClinicListItemDto> {
    const includeInactive = user?.roles?.includes(RoleEnum.ADMIN) === true;
    const qb = this.clinics.createQueryBuilder('clinic');

    qb.andWhere('clinic.id = :id', { id });

    // Anonymous, CUSTOMER, and CLINIC_ADMIN callers only see active clinics.
    if (!includeInactive) {
      qb.andWhere('clinic.is_active = :isActive', { isActive: true });
    }

    // Soft-deleted rows stay hidden for every role, including ADMIN.
    qb.andWhere('clinic.deleted_at IS NULL');

    const clinic = await qb.getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    return this.toListItem(clinic);
  }

  private profilePatch(dto: UpdateClinicDto): Partial<ClinicEntity> {
    const patch: Partial<ClinicEntity> = {};

    if (dto.name !== undefined) {
      patch.name = dto.name;
    }

    if (dto.description !== undefined) {
      patch.description = dto.description ?? null;
    }

    if (dto.phone !== undefined) {
      patch.phone = dto.phone ?? null;
    }

    if (dto.email !== undefined) {
      patch.email = dto.email ?? null;
    }

    if (dto.address !== undefined) {
      patch.address = dto.address ?? null;
    }

    if (dto.city !== undefined) {
      patch.city = dto.city ?? null;
    }

    if (dto.latitude !== undefined) {
      patch.latitude = this.toCoordinate(dto.latitude);
    }

    if (dto.longitude !== undefined) {
      patch.longitude = this.toCoordinate(dto.longitude);
    }

    if (dto.logo_url !== undefined) {
      patch.logo_url = dto.logo_url ?? null;
    }

    return patch;
  }

  private toCoordinate(value: number | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }

    return String(value);
  }

  private toListItem(clinic: ClinicEntity): ClinicListItemDto {
    return {
      id: clinic.id,
      name: clinic.name,
      description: clinic.description ?? null,
      phone: clinic.phone ?? null,
      email: clinic.email ?? null,
      address: clinic.address ?? null,
      city: clinic.city ?? null,
      latitude: clinic.latitude === null ? null : Number(clinic.latitude),
      longitude: clinic.longitude === null ? null : Number(clinic.longitude),
      logo_url: clinic.logo_url ?? null,
      is_active: clinic.is_active,
      created_at: new Date(clinic.created_at).toISOString(),
      updated_at: new Date(clinic.updated_at).toISOString(),
    };
  }
}
