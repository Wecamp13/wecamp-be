import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module.js';
import { PetEntity } from './entities/pet.entity.js';
import { PetsService } from './pets.service.js';
import { PetsController } from './pets.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([PetEntity]), MediaModule],
  controllers: [PetsController],
  providers: [PetsService],
})
export class PetsModule {}
