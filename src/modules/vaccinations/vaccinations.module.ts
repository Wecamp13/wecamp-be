import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import {
  PetVaccinationsController,
  VaccinationsController,
} from './vaccinations.controller.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { VaccinationsService } from './vaccinations.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([VaccinationRecordEntity, PetEntity])],
  controllers: [VaccinationsController, PetVaccinationsController],
  providers: [VaccinationsService],
})
export class VaccinationsModule {}
