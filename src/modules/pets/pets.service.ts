import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { MediaPurpose } from '../media/enums/media-purpose.enum.js';
import { MediaService } from '../media/media.service.js';
import type { CreatePetDto } from './dto/create-pet.dto.js';
import type { PetListItemDto } from './dto/pet-list-item.dto.js';
import { PetEntity } from './entities/pet.entity.js';
import { PetSpecies } from './enums/pet-species.enum.js';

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

  async findOneOwnedBy(id: string, ownerId: string): Promise<PetListItemDto> {
    const pet = await this.pets.findOneBy({ id, owner_user_id: ownerId });

    if (!pet) {
      throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    }

    return this.toPetProfile(pet);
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
