import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { RoleEntity } from './entities/role.entity.js';
import { Repository } from 'typeorm';
import { QueryRoleDto } from './dto/query-role.dto.js';
import { I18nService } from 'nestjs-i18n';

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,

    private readonly i18n: I18nService,
  ) {}

  async findAll(query: QueryRoleDto) {
    const page = Number(query.page);
    const limit = Number(query.limit);

    const qb = this.roleRepo.createQueryBuilder('role');

    if (query.name) {
      qb.andWhere(`role.name ILIKE :name`, { name: `%${query.name}%` });
    }

    if (query.description) {
      qb.andWhere('role.description ILIKE :description', {
        description: `%${query.description}%`,
      });
    }

    // sort
    const allowFields = ['name', 'description', 'created_at'];
    const sortBy = query.sort_by || 'created_at';
    const sortOrder = query.sort_order || 'DESC';

    if (!allowFields.includes(sortBy))
      throw new BadRequestException(
        this.i18n.t('errors.roles.invalid_sort_field'),
      );

    qb.orderBy(`role.${sortBy}`, sortOrder as 'ASC' | 'DESC');

    // query data
    let items: RoleEntity[];
    let total: number;

    // 1. query all (when limit === -1)
    if (limit === -1) {
      items = await qb.getMany();
      total = items.length;

      return {
        items,
        meta: {
          page: 1,
          total,
          limit,
          total_pages: 1,
        },
      };
    }

    // 2. query = limit & page
    const skip = (page - 1) * limit;
    qb.skip(skip).take(limit);
    [items, total] = await qb.getManyAndCount();
    return {
      items,
      meta: {
        limit,
        page,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const item = await this.roleRepo.findOne({ where: { id } });
    if (!item) {
      throw new NotFoundException(this.i18n.t('errors.roles.not_found'));
    }
    return item;
  }

  async update(id: string, updateRoleDto: UpdateRoleDto) {
    const item = await this.findOne(id);

    Object.assign(item, updateRoleDto);
    return await this.roleRepo.save(item);
  }
}
