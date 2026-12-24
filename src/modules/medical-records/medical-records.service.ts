import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import { MedicalRecordEntity } from './entities/medical-record.entity.js';
import { DiagnosisEntity } from './entities/diagnosis.entity.js';
import type {
  RecordQueryDto,
  CreateRecordDto,
  EditRecordDto,
  CreateDiagnosisDto,
  EditDiagnosisDto,
} from './medical-records.dto.js';

type Viewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;
// Choose which fields the API exposes and add visit details from the appointment.
function recordView(
  {
    id,
    appointment_id,
    findings,
    treatment,
    created_at,
    updated_at,
  }: MedicalRecordEntity,
  { pet_id, clinic_id, appointment_date }: AppointmentEntity,
) {
  return {
    id,
    appointment_id,
    pet_id,
    clinic_id,
    appointment_date,
    findings,
    treatment: treatment ?? null,
    created_at,
    updated_at,
  };
}
function diagnosisView({
  id,
  medical_record_id,
  name,
  notes,
  created_at,
  updated_at,
}: DiagnosisEntity) {
  return {
    id,
    medical_record_id,
    name,
    notes: notes ?? null,
    created_at,
    updated_at,
  };
}

@Injectable()
export class MedicalRecordsService {
  constructor(private readonly db: DataSource) {}

  // The appointment is the sole source of pet and clinic identity.
  private appointments(manager: EntityManager, user: Viewer, write = false) {
    const scopes: string[] = [];
    if (user.roles.includes(RoleEnum.CLINIC_ADMIN))
      scopes.push(
        'EXISTS (SELECT 1 FROM clinic_admins ca WHERE ca.clinic_id = a.clinic_id AND ca.user_id = :actor)',
      );
    // Ownership grants read access only, even when a customer also manages a clinic.
    if (!write && user.roles.includes(RoleEnum.CUSTOMER))
      scopes.push('(pet.owner_user_id = :actor AND a.requested_by = :actor)');
    if (!user.sub || !scopes.length) throw new ForbiddenException();
    const query = manager
      .createQueryBuilder(AppointmentEntity, 'a')
      .innerJoin('a.pet', 'pet')
      .innerJoin('a.clinic', 'clinic')
      .where('(' + scopes.join(' OR ') + ')', { actor: user.sub });
    // Lock the appointment until the transaction ends so writes for one visit run in order.
    return write ? query.setLock('pessimistic_write', undefined, ['a']) : query;
  }
  // Join each authorized visit to its record. Visits without a record drop out.
  private records(manager: EntityManager, user: Viewer, write = false) {
    return this.appointments(manager, user, write).innerJoinAndMapOne(
      'a.record',
      MedicalRecordEntity,
      'r',
      'r.appointment_id = a.id',
    );
  }
  // Use the same access checks for both IDs. Missing and inaccessible records both return 404.
  private async lookup(
    manager: EntityManager,
    user: Viewer,
    id: string,
    write = false,
    byAppointment = false,
  ) {
    const row = (await this.records(manager, user, write)
      .andWhere(byAppointment ? 'a.id = :id' : 'r.id = :id', { id })
      .getOne()) as
      (AppointmentEntity & { record: MedicalRecordEntity }) | null;
    if (!row) throw new NotFoundException('Medical record not found');
    return recordView(row.record, row);
  }
  detail(user: Viewer, id: string) {
    return this.lookup(this.db.manager, user, id);
  }
  byAppointment(user: Viewer, id: string) {
    return this.lookup(this.db.manager, user, id, false, true);
  }

  async list(user: Viewer, { page, limit, pet_id, clinic_id }: RecordQueryDto) {
    const q = this.records(this.db.manager, user);
    if (pet_id) q.andWhere('a.pet_id = :pet_id', { pet_id });
    if (clinic_id) q.andWhere('a.clinic_id = :clinic_id', { clinic_id });
    // Break date ties by ID so visits on the same day keep a stable order across pages.
    const [rows, total] = await q
      .orderBy('a.appointment_date', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getManyAndCount();
    return {
      items: rows.map((row) =>
        recordView(
          (row as AppointmentEntity & { record: MedicalRecordEntity }).record,
          row,
        ),
      ),
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  create(user: Viewer, id: string, body: CreateRecordDto) {
    return this.db.transaction(async (m) => {
      const visit = await this.appointments(m, user, true)
        .andWhere('a.id = :id', { id })
        .getOne();
      if (!visit) throw new NotFoundException('Appointment not found');
      // SCRUM-77: eligibility awaits PO/tech lead confirmation.
      if (visit.status !== AppointmentStatusEnum.COMPLETED)
        throw new ConflictException('Appointment must be completed');
      // The unique appointment ID prevents duplicates. A skipped insert becomes a 409 below.
      const inserted = await m
        .createQueryBuilder()
        .insert()
        .into(MedicalRecordEntity)
        .values({
          appointment_id: id,
          findings: body.findings,
          treatment: body.treatment ?? null,
        })
        .orIgnore()
        .returning('id')
        .execute();
      if (!inserted.raw.length)
        throw new ConflictException('Medical record already exists');
      return this.lookup(m, user, id, true, true);
    });
  }
  update(user: Viewer, id: string, body: EditRecordDto) {
    if (body.findings === undefined && body.treatment === undefined)
      throw new BadRequestException('No editable fields');
    return this.db.transaction(async (m) => {
      await this.lookup(m, user, id, true);
      // TypeORM skips omitted fields. An explicit null clears treatment.
      await m.update(MedicalRecordEntity, id, {
        findings: body.findings,
        treatment: body.treatment,
      });
      return this.lookup(m, user, id, true);
    });
  }
  async diagnoses(user: Viewer, id: string) {
    // Check access to the parent record before reading any diagnoses.
    await this.detail(user, id);
    const rows = await this.db.manager.find(DiagnosisEntity, {
      where: { medical_record_id: id },
      order: { created_at: 'ASC', id: 'ASC' },
    });
    return rows.map(diagnosisView);
  }
  addDiagnosis(user: Viewer, id: string, body: CreateDiagnosisDto) {
    return this.db.transaction(async (m) => {
      await this.lookup(m, user, id, true);
      const diagnosis = m.create(DiagnosisEntity, {
        medical_record_id: id,
        name: body.name,
        notes: body.notes ?? null,
      });
      return diagnosisView(await m.save(diagnosis));
    });
  }
  // Resolve the parent from the database and keep both IDs in the update or delete condition.
  private async writableDiagnosis(m: EntityManager, user: Viewer, id: string) {
    const diagnosis = await m.findOneBy(DiagnosisEntity, { id });
    if (!diagnosis) throw new NotFoundException();
    await this.lookup(m, user, diagnosis.medical_record_id, true);
    return { id, medical_record_id: diagnosis.medical_record_id };
  }
  updateDiagnosis(user: Viewer, id: string, body: EditDiagnosisDto) {
    if (body.name === undefined && body.notes === undefined)
      throw new BadRequestException('No editable fields');
    return this.db.transaction(async (m) => {
      const key = await this.writableDiagnosis(m, user, id);
      const result = await m.update(DiagnosisEntity, key, {
        name: body.name,
        notes: body.notes,
      });
      if (!result.affected) throw new NotFoundException();
      return diagnosisView(await m.findOneByOrFail(DiagnosisEntity, key));
    });
  }
  deleteDiagnosis(user: Viewer, id: string) {
    return this.db.transaction(async (m) => {
      const key = await this.writableDiagnosis(m, user, id);
      if (!(await m.delete(DiagnosisEntity, key)).affected)
        throw new NotFoundException();
    });
  }
}
