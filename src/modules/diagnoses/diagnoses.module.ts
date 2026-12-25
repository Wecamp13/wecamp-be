import { Module } from '@nestjs/common';
import { MedicalRecordsModule } from '../medical-records/medical-records.module.js';
import { DiagnosesController } from './diagnoses.controller.js';
import { DiagnosesService } from './diagnoses.service.js';

@Module({
  imports: [MedicalRecordsModule],
  controllers: [DiagnosesController],
  providers: [DiagnosesService],
})
export class DiagnosesModule {}
