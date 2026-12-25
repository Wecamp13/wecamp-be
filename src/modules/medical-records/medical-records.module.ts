import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiagnosisEntity } from '../diagnoses/entities/diagnosis.entity.js';
import { MedicalRecordEntity } from './entities/medical-record.entity.js';
import { MedicalRecordsController } from './medical-records.controller.js';
import { MedicalRecordsService } from './medical-records.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([MedicalRecordEntity, DiagnosisEntity])],
  controllers: [MedicalRecordsController],
  providers: [MedicalRecordsService],
  exports: [MedicalRecordsService],
})
export class MedicalRecordsModule {}
