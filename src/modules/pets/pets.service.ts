import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type { PetListItemDto } from './dto/pet-list-item.dto.js';
import { PetEntity } from './entities/pet.entity.js';

@Injectable()
export class PetsService {
  constructor(
    @InjectRepository(PetEntity)
    private readonly pets: Repository<PetEntity>,
  ) {}

  async findOwnedBy(ownerId: string): Promise<PetListItemDto[]> {
    const pets = await this.pets.find({
      where: { owner_user_id: ownerId },
      order: { created_at: 'DESC', id: 'DESC' },
    });

    return pets.map((pet) => ({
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
    }));
  }
}
