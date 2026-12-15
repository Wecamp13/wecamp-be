import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { PetListItemDto } from './dto/pet-list-item.dto.js';
import { PetEntity } from './entities/pet.entity.js';

@Injectable()
export class PetsService {
  constructor(
    @InjectRepository(PetEntity)
    private readonly pets: Repository<PetEntity>,
    private readonly i18n: I18nService,
  ) {}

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
