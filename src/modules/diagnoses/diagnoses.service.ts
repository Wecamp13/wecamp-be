import { Injectable } from '@nestjs/common';
import type { CreateDiagnosisDto } from './dto/create-diagnosis.dto.js';
import type { UpdateDiagnosisDto } from './dto/update-diagnosis.dto.js';
import {
  MedicalRecordsService,
  type DiagnosisView,
  type MedicalRecordViewer,
} from '../medical-records/medical-records.service.js';

@Injectable()
export class DiagnosesService {
  constructor(private readonly medicalRecordsService: MedicalRecordsService) {}

  findAll(
    user: MedicalRecordViewer,
    medicalRecordId: string,
  ): Promise<DiagnosisView[]> {
    return this.medicalRecordsService.diagnoses(user, medicalRecordId);
  }

  create(
    user: MedicalRecordViewer,
    medicalRecordId: string,
    dto: CreateDiagnosisDto,
  ): Promise<DiagnosisView> {
    return this.medicalRecordsService.addDiagnosis(user, medicalRecordId, dto);
  }

  update(
    user: MedicalRecordViewer,
    id: string,
    dto: UpdateDiagnosisDto,
  ): Promise<DiagnosisView> {
    return this.medicalRecordsService.updateDiagnosis(user, id, dto);
  }

  remove(user: MedicalRecordViewer, id: string): Promise<void> {
    return this.medicalRecordsService.deleteDiagnosis(user, id);
  }
}
