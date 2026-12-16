import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicEntity } from './entities/clinic.entity.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([ClinicEntity, ClinicServiceEntity])],
})
export class ClinicsModule {}
