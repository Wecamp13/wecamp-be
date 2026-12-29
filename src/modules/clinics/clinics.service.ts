import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { In, QueryFailedError } from 'typeorm';
import type {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { UserEntity } from '../users/entities/user.entity.js';
import type { CreateClinicDto } from './dto/create-clinic.dto.js';
import type { UpdateClinicDto } from './dto/update-clinic.dto.js';
import type { UpdateClinicStatusDto } from './dto/update-clinic-status.dto.js';
import type { ClinicListItemDto } from './dto/clinic-list-item.dto.js';
import type { ClinicListQueryDto } from './dto/clinic-list-query.dto.js';
import type { ClinicAdminListItemDto } from './dto/clinic-admin-list-item.dto.js';
import type { ClinicAdminsQueryDto } from './dto/clinic-admins-query.dto.js';
import type { AssignClinicAdminDto } from './dto/assign-clinic-admin.dto.js';
import { ClinicAdminEntity } from './entities/clinic-admin.entity.js';
import { ClinicEntity } from './entities/clinic.entity.js';
import { ClinicRegisterDto } from './dto/clinic-register.dto.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { ClinicListPublicDto } from './dto/clinic-list-public.dto.js';

const CLINIC_SORT_FIELDS = ['name', 'city', 'created_at'];
const CLINIC_ADMIN_SORT_FIELDS = ['joined_at'];

@Injectable()
export class ClinicsService {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,

    @InjectRepository(ClinicAdminEntity)
    private readonly clinicAdmins: Repository<ClinicAdminEntity>,

    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
  ) {}

  async findAll(
    query: ClinicListQueryDto,
    user?: AuthenticatedUser,
  ): Promise<PaginationResult<ClinicListItemDto>> {
    const includeInactive = user?.roles?.includes(RoleEnum.ADMIN) === true;

    return this.findClinicPage(query, (qb) => {
      // Anonymous, CUSTOMER, and CLINIC_ADMIN callers only see active clinics.
      if (!includeInactive) {
        qb.andWhere('clinic.is_active = :isActive', { isActive: true });
      }
    });
  }

  // Inactive clinics are included so the administrator can see why a clinic is
  // no longer public. The user id always comes from the access token.
  async findAssigned(
    query: ClinicListQueryDto,
    userId: string,
  ): Promise<PaginationResult<ClinicListItemDto>> {
    return this.findClinicPage(query, (qb) => {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM clinic_admins ca WHERE ca.clinic_id = clinic.id AND ca.user_id = :userId)',
        { userId },
      );
    });
  }

  private async findClinicPage(
    query: ClinicListQueryDto,
    applyScope: (qb: SelectQueryBuilder<ClinicEntity>) => void,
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

    applyScope(qb);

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

  async update(
    id: string,
    dto: UpdateClinicDto,
    user: AuthenticatedUser,
  ): Promise<ClinicListItemDto> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    await this.assertClinicUpdateScope(id, user);

    const saved = await this.clinics.save(
      Object.assign({}, clinic, this.profilePatch(dto)),
    );

    return this.toListItem(saved);
  }

  // ADMIN may update any non-deleted clinic. CLINIC_ADMIN must have a
  // clinic_admins row for this user and this clinic. The table primary key is
  // composite (user_id, clinic_id), so both columns are required.
  private async assertClinicUpdateScope(
    clinicId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    if (user.roles?.includes(RoleEnum.ADMIN) === true) {
      return;
    }

    const assignment = await this.clinicAdmins.findOne({
      where: { user_id: user.sub, clinic_id: clinicId },
    });

    if (!assignment) {
      throw new ForbiddenException(
        this.i18n.t('errors.clinics.update_scope_forbidden'),
      );
    }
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

  async remove(id: string): Promise<null> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    await this.clinics.softDelete(id);
    return null;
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

  async findAdmins(
    clinicId: string,
    query: ClinicAdminsQueryDto,
  ): Promise<PaginationResult<ClinicAdminListItemDto>> {
    const page = Number(query.page);
    const limit = Number(query.limit);
    const sortBy = query.sort_by || 'joined_at';
    const sortOrder = (query.sort_order || 'DESC').toUpperCase();

    if (!CLINIC_ADMIN_SORT_FIELDS.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_sort_field'),
      );
    }

    if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_sort_order'),
      );
    }

    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id: clinicId })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    const qb = this.clinicAdmins
      .createQueryBuilder('clinic_admin')
      .innerJoinAndSelect('clinic_admin.user', 'user')
      .andWhere('clinic_admin.clinic_id = :clinicId', { clinicId })
      .andWhere('user.deleted_at IS NULL')
      .orderBy(`clinic_admin.${sortBy}`, sortOrder);

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items: items.map((assignment) => this.toAdminListItem(assignment)),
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
      items: items.map((assignment) => this.toAdminListItem(assignment)),
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async assignAdmin(
    clinicId: string,
    dto: AssignClinicAdminDto,
  ): Promise<ClinicAdminListItemDto> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id: clinicId })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const userRepo = manager.getRepository(UserEntity);
        const roleRepo = manager.getRepository(RoleEntity);
        const clinicAdminRepo = manager.getRepository(ClinicAdminEntity);

        const user = await userRepo.findOne({
          where: { id: dto.user_id },
          relations: { roles: true },
        });

        if (!user) {
          throw new NotFoundException(
            this.i18n.t('errors.clinics.user_not_found'),
          );
        }

        // Create and register reject a user who already has any clinic_admins
        // row. The composite primary key is (user_id, clinic_id), but those
        // endpoints still treat an existing assignment as a conflict.
        const existingAssignment = await clinicAdminRepo.findOne({
          where: { user_id: dto.user_id },
        });

        if (existingAssignment) {
          throw new ConflictException(
            this.i18n.t('errors.clinics.clinic_admin_already_assigned'),
          );
        }

        const hasClinicAdminRole = user.roles?.some(
          (role) => role.name === RoleEnum.CLINIC_ADMIN,
        );

        if (!hasClinicAdminRole) {
          const clinicAdminRole = await roleRepo.findOne({
            where: { name: RoleEnum.CLINIC_ADMIN },
          });

          if (!clinicAdminRole) {
            throw new NotFoundException(
              this.i18n.t('errors.clinics.clinic_admin_role_not_found'),
            );
          }

          user.roles = [...(user.roles ?? []), clinicAdminRole];
          await userRepo.save(user);
        }

        const saved = await clinicAdminRepo.save(
          clinicAdminRepo.create({
            user_id: user.id,
            clinic_id: clinicId,
            joined_at: new Date(),
          }),
        );
        saved.user = user;

        return this.toAdminListItem(saved);
      });
    } catch (error) {
      this.rethrowConstraintViolation(error);
      throw error;
    }
  }

  async removeAdmin(clinicId: string, userId: string): Promise<null> {
    const clinic = await this.clinics
      .createQueryBuilder('clinic')
      .andWhere('clinic.id = :id', { id: clinicId })
      .andWhere('clinic.deleted_at IS NULL')
      .getOne();

    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }

    const assignment = await this.clinicAdmins.findOne({
      where: { user_id: userId, clinic_id: clinicId },
    });

    if (!assignment) {
      throw new NotFoundException(
        this.i18n.t('errors.clinics.assignment_not_found'),
      );
    }

    // Only this clinic_admins row is removed. The user account and the
    // CLINIC_ADMIN role stay in place, including when this was the last
    // assignment for that user.
    await this.clinicAdmins.delete({
      user_id: userId,
      clinic_id: clinicId,
    });

    return null;
  }

  async register(userId: string, dto: ClinicRegisterDto) {
    // Transaction:
    // 1. validate customer and check existing clinic assignment
    // 2. find CLINIC_ADMIN role
    // 3. add CLINIC_ADMIN role to USER_ROLES (if not exists)
    // 4. create a new CLINICS record
    // 5. create CLINIC_ADMINS record linking userId with clinicId

    const result = await this.clinics.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(UserEntity);
      const roleRepo = manager.getRepository(RoleEntity);
      const clinicRepo = manager.getRepository(ClinicEntity);
      const clinicAdminRepo = manager.getRepository(ClinicAdminEntity);

      // 1. Find user and acquire pessimistic write lock
      const user = await userRepo
        .createQueryBuilder('user')
        .where('user.id = :userId', { userId })
        .setLock('pessimistic_write')
        .getOne();

      if (!user) {
        throw new NotFoundException(this.i18n.t('errors.users.not_found'));
      }

      // 2. Load user roles
      const userWithRoles = await userRepo.findOne({
        where: { id: userId },
        relations: {
          roles: true,
        },
      });

      if (!userWithRoles) {
        throw new NotFoundException(this.i18n.t('errors.users.not_found'));
      }

      // 3. Validate user status
      if (!userWithRoles.is_active) {
        throw new BadRequestException(
          this.i18n.t('errors.clinics.user_inactive'),
        );
      }

      // 4. Validate CUSTOMER role
      const hasCustomerRole = userWithRoles.roles?.some(
        (role) => role.name === RoleEnum.CUSTOMER,
      );

      if (!hasCustomerRole) {
        throw new BadRequestException(
          this.i18n.t('errors.clinics.customer_role_required'),
        );
      }

      // 5. Check existing CLINIC_ADMIN role
      const hasClinicAdminRole = userWithRoles.roles?.some(
        (role) => role.name === RoleEnum.CLINIC_ADMIN,
      );

      if (hasClinicAdminRole) {
        throw new ConflictException(
          this.i18n.t('errors.clinics.clinic_admin_already_assigned'),
        );
      }

      // 6. Check existing clinic assignment
      const existingAssignment = await clinicAdminRepo.findOne({
        where: { user_id: userId },
      });

      if (existingAssignment) {
        throw new ConflictException(
          this.i18n.t('errors.clinics.clinic_admin_already_assigned'),
        );
      }

      // 7. Find CLINIC_ADMIN role
      const clinicAdminRole = await roleRepo.findOne({
        where: { name: RoleEnum.CLINIC_ADMIN },
      });

      if (!clinicAdminRole) {
        throw new NotFoundException(
          this.i18n.t('errors.clinics.clinic_admin_role_not_found'),
        );
      }

      // 8. Add CLINIC_ADMIN role
      userWithRoles.roles = [...(userWithRoles.roles ?? []), clinicAdminRole];

      await userRepo.save(userWithRoles);

      // 9. Create clinic
      const clinic = clinicRepo.create({
        name: dto.name,
        description: dto.description ?? null,
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        address: dto.address ?? null,
        city: dto.city ?? null,
        latitude: this.toCoordinate(dto.latitude),
        longitude: this.toCoordinate(dto.longitude),
        logo_url: dto.logo_url ?? null,
      });

      const createdClinic = await clinicRepo.save(clinic);

      // 10. Assign user as clinic admin
      const clinicAdmin = clinicAdminRepo.create({
        user_id: userId,
        clinic_id: createdClinic.id,
      });

      await clinicAdminRepo.save(clinicAdmin);

      // 11. Return clinic and clinic admin information
      return {
        clinic: createdClinic,
        clinic_admin: {
          id: userWithRoles.id,
          email: userWithRoles.email,
          full_name: userWithRoles.full_name,
        },
      };
    });

    const clinicItem = this.toListItem(result.clinic);

    return Object.assign(clinicItem, {
      clinic_admin: result.clinic_admin,
    });
  }

  async getPublic(query: ClinicListPublicDto) {
    const page = Number(query.page);
    const limit = Number(query.limit);

    if (
      query.min_price !== undefined &&
      query.max_price !== undefined &&
      query.min_price > query.max_price
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.clinics.invalid_price_range'),
      );
    }

    const qb = this.clinics
      .createQueryBuilder('clinic')
      .leftJoinAndSelect(
        'clinic.services',
        'service',
        'service.is_active = :serviceActive',
        { serviceActive: true },
      )
      .where('clinic.is_active = :clinicActive', {
        clinicActive: true,
      });

    // filter by city
    if (query.city?.trim()) {
      qb.andWhere('clinic.city ILIKE :city', {
        city: `%${query.city.trim()}%`,
      });
    }

    // search clinic name / service name
    if (query.clinic_name?.trim() && query.service_name?.trim()) {
      qb.andWhere(
        `(
        clinic.name ILIKE :clinicName
        OR EXISTS (
          SELECT 1
          FROM clinic_services search_service
          WHERE search_service.clinic_id = clinic.id
            AND search_service.is_active = TRUE
            AND search_service.name ILIKE :serviceName
            ${query.min_price !== undefined ? 'AND search_service.price >= :minPrice' : ''}
            ${query.max_price !== undefined ? 'AND search_service.price <= :maxPrice' : ''}
        )
      )`,
        {
          clinicName: `%${query.clinic_name.trim()}%`,
          serviceName: `%${query.service_name.trim()}%`,
          ...(query.min_price !== undefined && {
            minPrice: query.min_price,
          }),
          ...(query.max_price !== undefined && {
            maxPrice: query.max_price,
          }),
        },
      );
    } else if (query.clinic_name?.trim()) {
      qb.andWhere('clinic.name ILIKE :clinicName', {
        clinicName: `%${query.clinic_name.trim()}%`,
      });
    } else if (query.service_name?.trim()) {
      qb.andWhere(
        `EXISTS (
        SELECT 1
        FROM clinic_services search_service
        WHERE search_service.clinic_id = clinic.id
          AND search_service.is_active = TRUE
          AND search_service.name ILIKE :serviceName
          ${query.min_price !== undefined ? 'AND search_service.price >= :minPrice' : ''}
          ${query.max_price !== undefined ? 'AND search_service.price <= :maxPrice' : ''}
      )`,
        {
          serviceName: `%${query.service_name.trim()}%`,
          ...(query.min_price !== undefined && {
            minPrice: query.min_price,
          }),
          ...(query.max_price !== undefined && {
            maxPrice: query.max_price,
          }),
        },
      );
    }

    // filter price range
    if (query.min_price !== undefined || query.max_price !== undefined) {
      qb.andWhere(
        `EXISTS (
        SELECT 1
        FROM clinic_services price_service
        WHERE price_service.clinic_id = clinic.id
          AND price_service.is_active = TRUE
          ${query.min_price !== undefined ? 'AND price_service.price >= :minPrice' : ''}
          ${query.max_price !== undefined ? 'AND price_service.price <= :maxPrice' : ''}
      )`,
        {
          ...(query.min_price !== undefined && {
            minPrice: query.min_price,
          }),
          ...(query.max_price !== undefined && {
            maxPrice: query.max_price,
          }),
        },
      );
    }

    // sorting
    const sortFields: Record<string, string> = {
      created_at: 'clinic.created_at',
      updated_at: 'clinic.updated_at',
      name: 'clinic.name',
      city: 'clinic.city',
    };

    const sortBy = sortFields[query.sort_by] ?? 'clinic.created_at';
    const sortOrder = query.sort_order === 'ASC' ? 'ASC' : 'DESC';

    qb.orderBy(sortBy, sortOrder);

    // pagination
    if (limit !== -1) {
      qb.skip((page - 1) * limit).take(limit);
    }

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        description: clinic.description,
        address: clinic.address,
        city: clinic.city,
        latitude: clinic.latitude,
        longitude: clinic.longitude,
        logo_url: clinic.logo_url,
        services: (clinic.services ?? []).map((service) => ({
          id: service.id,
          name: service.name,
          price: service.price,
        })),
      })),
      meta: {
        page,
        limit,
        total,
        total_pages:
          limit === -1 ? (total > 0 ? 1 : 0) : Math.ceil(total / limit),
      },
    };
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

  private toAdminListItem(
    assignment: ClinicAdminEntity,
  ): ClinicAdminListItemDto {
    return {
      user_id: assignment.user_id,
      clinic_id: assignment.clinic_id,
      joined_at: new Date(assignment.joined_at).toISOString(),
      email: assignment.user.email,
      full_name: assignment.user.full_name,
      phone: assignment.user.phone ?? null,
      avatar_url: assignment.user.avatar_url ?? null,
    };
  }
}
