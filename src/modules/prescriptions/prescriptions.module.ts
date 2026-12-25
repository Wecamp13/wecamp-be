import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PrescriptionItemEntity } from './entities/prescription-item.entity.js';
import { PrescriptionEntity } from './entities/prescription.entity.js';
import { PatchPrescriptionBodyGuard } from './guards/patch-prescription-body.guard.js';
import { PatchPrescriptionItemBodyGuard } from './guards/patch-prescription-item-body.guard.js';
import { PrescriptionItemsController } from './prescription-items.controller.js';
import { PrescriptionsController } from './prescriptions.controller.js';
import { PrescriptionsService } from './prescriptions.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([PrescriptionEntity, PrescriptionItemEntity]),
  ],
  controllers: [PrescriptionsController, PrescriptionItemsController],
  providers: [
    PrescriptionsService,
    PatchPrescriptionBodyGuard,
    PatchPrescriptionItemBodyGuard,
  ],
})
export class PrescriptionsModule {}
