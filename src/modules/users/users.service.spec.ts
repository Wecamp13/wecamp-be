import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';

import { UsersService } from './users.service.js';
import { UserEntity } from './entities/user.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import type { QueryUserDto } from './dto/query-user.dto.js';

describe('UsersService', () => {
  let service: UsersService;

  const queryBuilder = {
    leftJoinAndSelect: vi.fn(),
    distinct: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const userRepo = {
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
        UsersService,
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        { provide: getRepositoryToken(RoleEntity), useValue: {} },
        { provide: I18nService, useValue: i18nServiceMock },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('defaults sorting to created_at DESC and searches email partially', async () => {
    await service.findAll({
      page: 1,
      limit: 10,
      email: 'gmail',
    } as QueryUserDto);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'user.email ILIKE :email',
      { email: '%gmail%' },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'user.created_at',
      'DESC',
    );
  });

  it('returns every record when limit is -1', async () => {
    queryBuilder.getMany.mockResolvedValue([]);

    const result = await service.findAll({
      page: 1,
      limit: -1,
    } as QueryUserDto);

    expect(queryBuilder.skip).not.toHaveBeenCalled();
    expect(result.meta).toEqual({
      page: 1,
      limit: -1,
      total: 0,
      total_pages: 1,
    });
  });
});
