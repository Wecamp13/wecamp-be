import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { I18nService } from 'nestjs-i18n';
import { UserEntity } from './entities/user.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';

import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUserDto } from './dto/query-user.dto.js';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { hashPassword } from '../../common/utils/password.util.js';
import { ChangeStatusDto } from './dto/change-status-user.dto.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,

    private readonly i18n: I18nService,
  ) {}

  private async findRoles(roleIds: string[]): Promise<RoleEntity[]> {
    const uniqueRoleIds = [...new Set(roleIds)];

    const roles = await this.roleRepo.find({
      where: {
        id: In(uniqueRoleIds),
      },
    });

    if (roles.length !== uniqueRoleIds.length) {
      throw new NotFoundException(this.i18n.t('errors.users.roles_not_found'));
    }

    return roles;
  }

  async create(createUserDto: CreateUserDto) {
    const { email, password, role_ids, ...userData } = createUserDto;

    const isEmailExisted = await this.userRepo.exists({
      where: { email },
    });

    if (isEmailExisted) {
      throw new ConflictException(
        this.i18n.t('errors.users.email_already_exists'),
      );
    }

    const roles = await this.findRoles(role_ids);
    const password_hash = await hashPassword(password);

    const user = this.userRepo.create({
      ...userData,
      email,
      password_hash,
      roles,
    });

    const saved = await this.userRepo.save(user);

    return this.findOne(saved.id);
  }

  async findAll(query: QueryUserDto): Promise<PaginationResult<UserEntity>> {
    const page = Number(query.page);
    const limit = Number(query.limit);

    const qb = this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .distinct(true);

    if (query.email) {
      qb.andWhere('user.email ILIKE :email', {
        email: `%${query.email}%`,
      });
    }

    if (query.full_name) {
      qb.andWhere('user.full_name ILIKE :full_name', {
        full_name: `%${query.full_name}%`,
      });
    }

    if (query.phone) {
      qb.andWhere('user.phone ILIKE :phone', {
        phone: `%${query.phone}%`,
      });
    }

    if (query.role) {
      qb.andWhere('role.name = :role', {
        role: query.role,
      });
    }

    const allowedSortFields = ['email', 'full_name', 'phone', 'created_at'];

    const sortBy = query.sort_by || 'created_at';
    const sortOrder = query.sort_order || 'DESC';

    if (!allowedSortFields.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.users.invalid_sort_field'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder.toUpperCase())) {
      throw new BadRequestException(
        this.i18n.t('errors.users.invalid_sort_order'),
      );
    }

    qb.orderBy(`user.${sortBy}`, sortOrder.toUpperCase() as 'ASC' | 'DESC');

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items,
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: {
        roles: true,
      },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.users.not_found'));
    }

    return user;
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: {
        roles: true,
      },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.users.not_found'));
    }

    const { email, password, role_ids, ...userData } = updateUserDto;

    if (email && email !== user.email) {
      const isEmailExisted = await this.userRepo.exists({
        where: {
          email,
          id: Not(id),
        },
      });

      if (isEmailExisted) {
        throw new ConflictException(
          this.i18n.t('errors.users.email_already_exists'),
        );
      }

      user.email = email;
    }

    if (password) {
      user.password_hash = await hashPassword(password);
    }

    if (role_ids !== undefined) {
      user.roles = await this.findRoles(role_ids);
    }

    Object.assign(user, userData);

    await this.userRepo.save(user);

    return this.findOne(id);
  }

  async changeStatus(
    id: string,
    changeStatusDto: ChangeStatusDto,
    currentUserId: string,
  ) {
    if (id === currentUserId) {
      throw new BadRequestException(
        this.i18n.t('errors.users.cannot_change_own_status'),
      );
    }

    const existed = await this.findOne(id);
    existed.is_active = changeStatusDto.is_active;

    await this.userRepo.save(existed);
    return this.findOne(id);
  }

  async remove(id: string, currentUserId: string) {
    if (id === currentUserId) {
      throw new BadRequestException(
        this.i18n.t('errors.users.cannot_delete_self'),
      );
    }

    const user = await this.userRepo.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.users.not_found'));
    }

    await this.userRepo.softDelete(id);

    return null;
  }
}
