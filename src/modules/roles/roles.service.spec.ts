import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RolesService } from './roles.service.js';
import { RoleEntity } from './entities/role.entity.js';
import type { QueryRoleDto } from './dto/query-role.dto.js';
import { I18nService } from 'nestjs-i18n';

describe('RolesService', () => {
  let service: RolesService;

  const queryBuilder = {
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const roleRepo = {
    createQueryBuilder: vi.fn(() => queryBuilder),
  };

  const i18nServiceMock = {
    t: vi.fn((key: string) => key),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    for (const method of Object.values(queryBuilder)) {
      method.mockReturnValue(queryBuilder);
    }
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(RoleEntity), useValue: roleRepo },
        { provide: I18nService, useValue: i18nServiceMock },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('defaults sorting to created_at DESC', async () => {
    await service.findAll({ page: 1, limit: 10 } as QueryRoleDto);

    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'role.created_at',
      'DESC',
    );
  });

  it('searches name partially and honours the requested sort', async () => {
    await service.findAll({
      page: 1,
      limit: 10,
      name: 'admin',
      sort_by: 'name',
      sort_order: 'ASC',
    } as QueryRoleDto);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'role.name ILIKE :name',
      { name: '%admin%' },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('role.name', 'ASC');
  });

  it('rejects sort fields that are not allowed', async () => {
    await expect(
      service.findAll({
        page: 1,
        limit: 10,
        sort_by: 'users',
      } as QueryRoleDto),
    ).rejects.toThrow('errors.roles.invalid_sort_field');
  });
});
