import { Injectable, NotImplementedException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreatePrescriptionDto } from './dto/create-prescription.dto.js';
import type { CreatePrescriptionItemDto } from './dto/create-prescription-item.dto.js';
import type { QueryPrescriptionItemDto } from './dto/query-prescription-item.dto.js';
import type {
  PrescriptionDto,
  PrescriptionItemDto,
  PrescriptionItemListDto,
} from './dto/prescription-response.dto.js';
import type { UpdatePrescriptionDto } from './dto/update-prescription.dto.js';
import type { UpdatePrescriptionItemDto } from './dto/update-prescription-item.dto.js';

// Business logic, auth-scope joins and medical-record lookup belong to
// SCRUM-278 through SCRUM-285.
@Injectable()
export class PrescriptionsService {
  constructor(private readonly i18n: I18nService) {}

  private notImplemented(): never {
    throw new NotImplementedException(
      this.i18n.t('errors.prescriptions.not_implemented'),
    );
  }

  findByMedicalRecordId(
    _medicalRecordId: string,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionDto> {
    this.notImplemented();
  }

  create(
    _medicalRecordId: string,
    _dto: CreatePrescriptionDto,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionDto> {
    this.notImplemented();
  }

  update(
    _id: string,
    _dto: UpdatePrescriptionDto,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionDto> {
    this.notImplemented();
  }

  remove(_id: string, _user: RequestWithUser['user']): Promise<null> {
    this.notImplemented();
  }

  listItems(
    _prescriptionId: string,
    _query: QueryPrescriptionItemDto,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionItemListDto> {
    this.notImplemented();
  }

  addItem(
    _prescriptionId: string,
    _dto: CreatePrescriptionItemDto,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionItemDto> {
    this.notImplemented();
  }

  updateItem(
    _id: string,
    _dto: UpdatePrescriptionItemDto,
    _user: RequestWithUser['user'],
  ): Promise<PrescriptionItemDto> {
    this.notImplemented();
  }

  removeItem(_id: string, _user: RequestWithUser['user']): Promise<null> {
    this.notImplemented();
  }
}
