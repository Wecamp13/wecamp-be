import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import { VaccinationsController } from './vaccinations.controller.js';
import { VaccinationsService } from './vaccinations.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([VaccinationRecordEntity])],
  controllers: [VaccinationsController],
  providers: [VaccinationsService],
})
export class VaccinationsModule {}
