import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import type { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';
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
