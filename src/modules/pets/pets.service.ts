import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';

import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';

import { MediaPurpose } from '../media/enums/media-purpose.enum.js';
import { MediaService } from '../media/media.service.js';

import type { CreatePetDto } from './dto/create-pet.dto.js';
import type {
  PetListItemDto,
  PetSummaryDto,
  PetDetailsDto,
} from './dto/pet-list-item.dto.js';
import type { QueryPetDto } from './dto/query-pet.dto.js';
import type { UpdatePetDto } from './dto/update-pet.dto.js';
import { PetEntity } from './entities/pet.entity.js';
import { PetSpecies } from './enums/pet-species.enum.js';

type Viewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;

@Injectable()
export class PetsService {
  constructor(
    @InjectRepository(PetEntity)
    private readonly pets: Repository<PetEntity>,
    private readonly i18n: I18nService,
    private readonly media: MediaService,
  ) {}

  async create(ownerId: string, dto: CreatePetDto): Promise<PetListItemDto> {
    const avatarUrl = dto.avatar_file_id
      ? await this.media.validateImageReference(
          dto.avatar_file_id,
          MediaPurpose.AVATAR_PET,
        )
      : null;

    const pet = this.pets.create({
      owner_user_id: ownerId,
      name: dto.name,
      species:
        dto.species === PetSpecies.OTHER ? dto.species_other! : dto.species,
      breed: dto.breed ?? null,
      gender: dto.gender ?? null,
      date_of_birth: dto.date_of_birth ?? null,
      weight: dto.weight?.toString() ?? null,
      color: dto.color ?? null,
      notes: dto.notes ?? null,
      avatar_url: avatarUrl,
    });

    return this.toPetProfile(await this.pets.save(pet));
  }

  async findOwnedBy(ownerId: string): Promise<PetListItemDto[]> {
    const pets = await this.pets.find({
      where: { owner_user_id: ownerId },
      order: { created_at: 'DESC', id: 'DESC' },
    });

    return pets.map((pet) => this.toPetProfile(pet));
  }

  private visiblePets(viewer: Viewer) {
    const qb = this.pets.createQueryBuilder('pet');

    if (viewer.roles.includes(RoleEnum.ADMIN)) {
      qb.leftJoin('pet.owner', 'owner').addSelect([
        'owner.id',
        'owner.full_name',
      ]);

      return { qb, isAdmin: true };
    }

    if (!viewer.roles.includes(RoleEnum.CUSTOMER) || !viewer.sub) {
      throw new ForbiddenException(this.i18n.t('errors.pets.forbidden'));
    }

    qb.andWhere('pet.owner_user_id = :viewerId', {
      viewerId: viewer.sub,
    });

    return { qb, isAdmin: false };
  }

  async update(
    id: string,
    viewer: Viewer,
    dto: UpdatePetDto,
  ): Promise<PetListItemDto> {
    const changes: Partial<PetEntity> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.species !== undefined) {
      changes.species =
        dto.species === PetSpecies.OTHER ? dto.species_other! : dto.species;
    }
    if (dto.breed !== undefined) changes.breed = dto.breed;
    if (dto.gender !== undefined) changes.gender = dto.gender;
    if (dto.date_of_birth !== undefined)
      changes.date_of_birth = dto.date_of_birth;
    if (dto.weight !== undefined)
      changes.weight = dto.weight?.toString() ?? null;
    if (dto.color !== undefined) changes.color = dto.color;
    if (dto.notes !== undefined) changes.notes = dto.notes;
    if (!Object.keys(changes).length && dto.avatar_file_id === undefined) {
      throw new BadRequestException(this.i18n.t('errors.pets.empty_update'));
    }

    const { qb, isAdmin } = this.visiblePets(viewer);
    if (!(await qb.andWhere('pet.id = :id', { id }).getExists())) {
      throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    }
    if (dto.avatar_file_id !== undefined) {
      changes.avatar_url =
        dto.avatar_file_id === null
          ? null
          : await this.media.validateImageReference(
              dto.avatar_file_id,
              MediaPurpose.AVATAR_PET,
            );
    }

    // Recheck access at write time in case the pet changed during image lookup.
    const update = this.pets
      .createQueryBuilder()
      .update(PetEntity)
      .set(changes)
      .where('id = :id', { id })
      .andWhere('deleted_at IS NULL');
    if (!isAdmin) {
      update.andWhere('owner_user_id = :viewerId', { viewerId: viewer.sub });
    }
    // Raw PostgreSQL dates must stay calendar dates, without timezone conversion.
    const result = await update
      .returning(
        'id, name, species, breed, gender, date_of_birth::text AS date_of_birth, weight, color, notes, avatar_url',
      )
      .execute();
    const [pet] = result.raw as PetEntity[];
    if (!pet) throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    return this.toPetProfile(pet);
  }

  async findAll(
    viewer: Viewer,
    query: QueryPetDto,
  ): Promise<PaginationResult<PetSummaryDto>> {
    const {
      page,
      limit,
      search,
      species,
      gender,
      owner_user_id,
      sort_by,
      sort_order,
    } = query;

    const { qb, isAdmin } = this.visiblePets(viewer);

    if (owner_user_id) {
      if (!isAdmin) {
        throw new BadRequestException(this.i18n.t('errors.pets.owner_filter'));
      }

      qb.andWhere('pet.owner_user_id = :ownerId', {
        ownerId: owner_user_id,
      });
    }

    if (species) {
      qb.andWhere('LOWER(pet.species) = LOWER(:species)', { species });
    }

    if (gender) {
      qb.andWhere('pet.gender = :gender', { gender });
    }

    if (search) {
      const columns = isAdmin
        ? ['pet.name', 'owner.full_name', 'owner.email', 'owner.phone']
        : ['pet.name'];

      const matches = columns
        .map((column) => column + ' ILIKE :term')
        .join(' OR ');

      qb.andWhere('(' + matches + ')', {
        term: '%' + search.replace(/[\\%_]/g, '\\$&') + '%',
      });
    }

    const [pets, total] = await qb
      .orderBy('pet.' + sort_by, sort_order)
      .addOrderBy('pet.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const items = pets.map((pet) => {
      const profile: PetSummaryDto = this.toPetProfile(pet);

      if (isAdmin && pet.owner) {
        const { id, full_name } = pet.owner;
        profile.owner = { id, full_name };
      }

      return profile;
    });

    return {
      items,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, viewer: Viewer): Promise<PetDetailsDto> {
    const { qb, isAdmin } = this.visiblePets(viewer);

    if (isAdmin) {
      qb.addSelect(['owner.email', 'owner.phone']);
    }

    const pet = await qb.andWhere('pet.id = :id', { id }).getOne();

    if (!pet) {
      throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    }

    const profile: PetDetailsDto = this.toPetProfile(pet);

    if (isAdmin && pet.owner) {
      const { id, full_name, email, phone } = pet.owner;
      profile.owner = { id, full_name, email, phone };
    }

    return profile;
  }

  async remove(id: string, viewer: Viewer): Promise<null> {
    const isAdmin = viewer.roles.includes(RoleEnum.ADMIN);
    if (
      !viewer.sub ||
      (!isAdmin && !viewer.roles.includes(RoleEnum.CUSTOMER))
    ) {
      throw new ForbiddenException(this.i18n.t('errors.pets.delete_forbidden'));
    }

    // TypeORM adds deleted_at IS NULL to the same write as the ownership check.
    const result = await this.pets
      .createQueryBuilder()
      .softDelete()
      .where(isAdmin ? { id } : { id, owner_user_id: viewer.sub })
      .execute();

    if (!result.affected) {
      throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    }
    return null;
  }

  private toPetProfile(pet: PetEntity): PetListItemDto {
    return {
      id: pet.id,
      name: pet.name,
      species: pet.species,
      breed: pet.breed,
      gender: pet.gender,
      date_of_birth: pet.date_of_birth,
      weight: pet.weight === null ? null : Number(pet.weight),
      color: pet.color,
      notes: pet.notes,
      avatar_url: pet.avatar_url,
    };
  }
}
