import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClinicsModule } from '../clinics/clinics.module.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';
import { ClinicServicesController } from './clinic-services.controller.js';
import { ClinicAssignmentGuard } from './guards/clinic-assignment.guard.js';
import { PatchClinicServiceBodyGuard } from './guards/patch-clinic-service-body.guard.js';
import { ClinicServicesService } from './clinic-services.service.js';
import { ClinicServiceStatusService } from './clinic-service-status.service.js';

@Module({
  imports: [
    ClinicsModule,
    TypeOrmModule.forFeature([
      ClinicEntity,
      ClinicAdminEntity,
      ClinicServiceEntity,
    ]),
  ],
  controllers: [ClinicServicesController],
  providers: [
    ClinicServicesService,
    ClinicServiceStatusService,
    ClinicAssignmentGuard,
    PatchClinicServiceBodyGuard,
  ],
  exports: [ClinicServicesService],
})
export class ClinicServicesModule {}
