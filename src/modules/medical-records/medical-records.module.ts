import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MedicalRecordEntity } from './entities/medical-record.entity.js';
import { DiagnosisEntity } from './entities/diagnosis.entity.js';
import { MedicalRecordsController } from './medical-records.controller.js';
import { MedicalRecordsService } from './medical-records.service.js';
@Module({
  imports: [TypeOrmModule.forFeature([MedicalRecordEntity, DiagnosisEntity])],
  providers: [MedicalRecordsService],
  controllers: [MedicalRecordsController],
})
export class MedicalRecordsModule {}
