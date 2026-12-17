import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';
import { ClinicServicesController } from './clinic-services.controller.js';
import { ClinicServicesService } from './clinic-services.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ClinicEntity, ClinicServiceEntity])],
  controllers: [ClinicServicesController],
  providers: [ClinicServicesService],
})
export class ClinicServicesModule {}
