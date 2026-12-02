import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';

import { UserEntity } from './entities/user.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';

import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUserDto } from './dto/query-user.dto.js';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { hashPassword } from '../../common/utils/password.util.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
  ) {}

  // Create user
  async create(createUserDto: CreateUserDto) {
    const { email, password, role_id, ...userData } = createUserDto;

    // Check email
    const isEmailExisted = await this.userRepo.exists({
      where: { email },
    });

    if (isEmailExisted) {
      throw new BadRequestException(
        'Email is already in use by another account',
      );
    }

    // Check role
    const role = await this.roleRepo.findOne({
      where: { id: role_id },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    // Hash password
    const password_hash = await hashPassword(password);

    const user = this.userRepo.create({
      ...userData,
      email,
      password_hash,
      role,
    });

    const saved = await this.userRepo.save(user);

    return this.findOne(saved.id);
  }

  // Get all users with pagination and filters
  async findAll(query: QueryUserDto): Promise<PaginationResult<UserEntity>> {
    const page = Number(query.page);
    const limit = Number(query.limit);

    const qb = this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role');

    // Search filters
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

    // Sorting
    const allowedSortFields = ['email', 'full_name', 'phone', 'created_at'];

    const sortBy = query.sort_by || 'created_at';
    const sortOrder = query.sort_order || 'DESC';

    if (!allowedSortFields.includes(sortBy)) {
      throw new BadRequestException('Invalid sort field');
    }

    if (!['ASC', 'DESC'].includes(sortOrder.toUpperCase())) {
      throw new BadRequestException('Invalid sort order');
    }

    qb.orderBy(`user.${sortBy}`, sortOrder.toUpperCase() as 'ASC' | 'DESC');

    // Get all records when limit = -1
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

    // Pagination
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

  // Get user by ID
  async findOne(id: string) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: {
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  // Update user
  async update(id: string, updateUserDto: UpdateUserDto) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: {
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { email, password, role_id, ...userData } = updateUserDto;

    // Check email duplication
    if (email && email !== user.email) {
      const isEmailExisted = await this.userRepo.exists({
        where: {
          email,
          id: Not(id),
        },
      });

      if (isEmailExisted) {
        throw new BadRequestException(
          'Email is already in use by another account',
        );
      }

      user.email = email;
      user.is_email_verified = false;
    }

    // Update password
    if (password) {
      user.password_hash = await hashPassword(password);
    }

    // Update role (only if role_id is provided)
    if (role_id) {
      const role = await this.roleRepo.findOne({
        where: { id: role_id },
      });

      if (!role) {
        throw new NotFoundException('Role not found');
      }

      user.role = role;
    }

    Object.assign(user, userData);

    await this.userRepo.save(user);

    return this.findOne(id);
  }

  // Soft delete user
  async remove(id: string) {
    const user = await this.userRepo.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.userRepo.softDelete(id);

    return null;
  }
}
