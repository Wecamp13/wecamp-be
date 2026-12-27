import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { QueryFailedError } from 'typeorm';
import type { DataSource, EntityManager, SelectQueryBuilder } from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import type { CreateDiagnosisDto } from '../diagnoses/dto/create-diagnosis.dto.js';
import type { UpdateDiagnosisDto } from '../diagnoses/dto/update-diagnosis.dto.js';
import { DiagnosisEntity } from '../diagnoses/entities/diagnosis.entity.js';
import type { CreateRecordDto } from './dto/create-record.dto.js';
import type { QueryRecordDto } from './dto/query-record.dto.js';
import type { UpdateRecordDto } from './dto/update-record.dto.js';
import { MedicalRecordEntity } from './entities/medical-record.entity.js';

export type MedicalRecordViewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;

type AppointmentRecordRow = AppointmentEntity & {
  record: MedicalRecordEntity;
};

export interface DiagnosisView {
  id: string;
  medical_record_id: string;
  name: string;
  description: string | null;
  severity: string | null;
}

export interface MedicalRecordView {
  id: string;
  appointment_id: string;
  pet_id: string;
  clinic_id: string;
  appointment_date: string;
  examined_by: string;
  examination_notes: string | null;
  treatment_notes: string | null;
  examined_at: Date;
  created_at: Date;
  updated_at: Date;
  appointment?: {
    id: string;
    appointment_date: string;
    status: string;
  };
  pet?: {
    id: string;
    name: string;
    species: string;
  };
  clinic?: {
    id: string;
    name: string;
  };
  examiner?: {
    id: string;
    full_name: string;
  };
  diagnoses?: DiagnosisView[];
}

/** Minimal, role-scoped projection for the Dashboard. */
export interface MedicalRecordDashboardSummary {
  id: string;
  appointment_id: string;
  pet_id: string;
  pet_name: string;
  clinic_id: string;
  clinic_name: string;
  appointment_date: string;
  examined_at: Date;
}

function diagnosisView({
  id,
  medical_record_id,
  name,
  description,
  severity,
}: Pick<
  DiagnosisEntity,
  'id' | 'medical_record_id' | 'name' | 'description' | 'severity'
>): DiagnosisView {
  return {
    id,
    medical_record_id,
    name,
    description: description ?? null,
    severity: severity ?? null,
  };
}

function recordView(
  record: MedicalRecordEntity,
  appointment: AppointmentEntity,
): MedicalRecordView {
  const view: MedicalRecordView = {
    id: record.id,
    appointment_id: record.appointment_id,
    pet_id: appointment.pet_id,
    clinic_id: appointment.clinic_id,
    appointment_date: appointment.appointment_date,
    examined_by: record.examined_by,
    examination_notes: record.examination_notes ?? null,
    treatment_notes: record.treatment_notes ?? null,
    examined_at: record.examined_at,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };

  if (appointment.id) {
    view.appointment = {
      id: appointment.id,
      appointment_date: appointment.appointment_date,
      status: appointment.status,
    };
  }
  if (appointment.pet) {
    view.pet = {
      id: appointment.pet.id,
      name: appointment.pet.name,
      species: appointment.pet.species,
    };
  }
  if (appointment.clinic) {
    view.clinic = { id: appointment.clinic.id, name: appointment.clinic.name };
  }
  if (record.examiner) {
    view.examiner = {
      id: record.examiner.id,
      full_name: record.examiner.full_name,
    };
  }
  if (record.diagnoses) {
    view.diagnoses = record.diagnoses.map(diagnosisView);
  }

  return view;
}

@Injectable()
export class MedicalRecordsService {
  constructor(
    @InjectDataSource()
    private readonly db: DataSource,
    private readonly i18n: I18nService,
  ) {}

  // The appointment is the source of pet and clinic identity and access scope.
  private appointments(
    manager: EntityManager,
    user: MedicalRecordViewer,
    write = false,
  ): SelectQueryBuilder<AppointmentEntity> {
    const roles = user.roles ?? [];
    const isAdmin = roles.includes(RoleEnum.ADMIN);
    const scopes: string[] = [];

    if (roles.includes(RoleEnum.CLINIC_ADMIN)) {
      scopes.push(
        'EXISTS (SELECT 1 FROM clinic_admins ca WHERE ca.clinic_id = a.clinic_id AND ca.user_id = :actor)',
      );
    }
    // Ownership only grants read access, even when a customer also manages a clinic.
    if (!write && roles.includes(RoleEnum.CUSTOMER)) {
      scopes.push('(pet.owner_user_id = :actor AND a.requested_by = :actor)');
    }

    if (!user.sub || (!isAdmin && !scopes.length)) {
      throw new ForbiddenException(this.i18n.t('errors.auth.forbidden'));
    }

    const query = manager
      .createQueryBuilder(AppointmentEntity, 'a')
      .innerJoin('a.pet', 'pet')
      .innerJoin('a.clinic', 'clinic');

    if (isAdmin) {
      query.where('1 = 1');
    } else {
      query.where('(' + scopes.join(' OR ') + ')', { actor: user.sub });
    }

    return write ? query.setLock('pessimistic_write', undefined, ['a']) : query;
  }

  private records(
    manager: EntityManager,
    user: MedicalRecordViewer,
    write = false,
  ): SelectQueryBuilder<AppointmentEntity> {
    return this.appointments(manager, user, write).innerJoinAndMapOne(
      'a.record',
      MedicalRecordEntity,
      'r',
      'r.appointment_id = a.id',
    );
  }

  private async lookup(
    manager: EntityManager,
    user: MedicalRecordViewer,
    id: string,
    write = false,
    byAppointment = false,
  ): Promise<AppointmentRecordRow> {
    const row = (await this.records(manager, user, write)
      .andWhere(byAppointment ? 'a.id = :id' : 'r.id = :id', { id })
      .getOne()) as AppointmentRecordRow | null;

    if (!row?.record) {
      throw new NotFoundException(
        this.i18n.t('errors.medical_records.not_found'),
      );
    }

    return row;
  }

  private async recordDetails(
    manager: EntityManager,
    user: MedicalRecordViewer,
    id: string,
    byAppointment = false,
  ): Promise<MedicalRecordView> {
    const row = await this.lookup(manager, user, id, false, byAppointment);
    const record = await manager.findOne(MedicalRecordEntity, {
      where: { id: row.record.id },
      relations: {
        examiner: true,
        diagnoses: true,
        appointment: { pet: true, clinic: true },
      },
    });

    if (!record) {
      return recordView(row.record, row);
    }

    return recordView(record, record.appointment ?? row);
  }

  detail(user: MedicalRecordViewer, id: string): Promise<MedicalRecordView> {
    return this.recordDetails(this.db.manager, user, id);
  }

  byAppointment(
    user: MedicalRecordViewer,
    id: string,
  ): Promise<MedicalRecordView> {
    return this.recordDetails(this.db.manager, user, id, true);
  }

  async list(
    user: MedicalRecordViewer,
    query: QueryRecordDto,
  ): Promise<PaginationResult<MedicalRecordView>> {
    const page = Number(query.page);
    const limit = Number(query.limit);
    const qb = this.records(this.db.manager, user);

    if (query.pet_id) {
      qb.andWhere('a.pet_id = :pet_id', { pet_id: query.pet_id });
    }
    if (query.clinic_id) {
      qb.andWhere('a.clinic_id = :clinic_id', { clinic_id: query.clinic_id });
    }

    const allowedSortFields = [
      'appointment_date',
      'examined_at',
      'created_at',
      'updated_at',
    ];
    const sortBy = query.sort_by || 'created_at';
    const sortOrder = (query.sort_order || 'DESC').toUpperCase();

    if (!allowedSortFields.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.medical_records.invalid_sort_field'),
      );
    }
    if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
      throw new BadRequestException(
        this.i18n.t('errors.medical_records.invalid_sort_order'),
      );
    }

    const sortColumn =
      sortBy === 'appointment_date' ? 'a.appointment_date' : `r.${sortBy}`;
    qb.orderBy(sortColumn, sortOrder as 'ASC' | 'DESC');

    if (limit === -1) {
      const rows = (await qb.getMany()) as AppointmentRecordRow[];

      return {
        items: rows.map((row) => recordView(row.record, row)),
        meta: {
          page: 1,
          limit,
          total: rows.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [rows, total] = (await qb.getManyAndCount()) as [
      AppointmentRecordRow[],
      number,
    ];

    return {
      items: rows.map((row) => recordView(row.record, row)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Returns a small recent-record projection using this module's existing
   * medical-record authorization scope. Clinical notes are never selected into
   * the Dashboard response.
   */
  async recentForDashboard(
    user: MedicalRecordViewer,
    limit = 5,
  ): Promise<MedicalRecordDashboardSummary[]> {
    const rows = (await this.records(this.db.manager, user)
      .addSelect('pet')
      .addSelect('clinic')
      .orderBy('r.examined_at', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .take(limit)
      .getMany()) as AppointmentRecordRow[];

    return rows.map((row) => ({
      id: row.record.id,
      appointment_id: row.record.appointment_id,
      pet_id: row.pet_id,
      pet_name: row.pet.name,
      clinic_id: row.clinic_id,
      clinic_name: row.clinic.name,
      appointment_date: row.appointment_date,
      examined_at: row.record.examined_at,
    }));
  }

  async create(
    user: MedicalRecordViewer,
    id: string,
    dto: CreateRecordDto,
  ): Promise<MedicalRecordView> {
    try {
      return await this.db.transaction(async (manager) => {
        const visit = await this.appointments(manager, user, true)
          .andWhere('a.id = :id', { id })
          .getOne();

        if (!visit) {
          throw new NotFoundException(
            this.i18n.t('errors.medical_records.appointment_not_found'),
          );
        }
        if (visit.status !== AppointmentStatusEnum.COMPLETED) {
          throw new ConflictException(
            this.i18n.t('errors.medical_records.appointment_not_completed'),
          );
        }

        const record = manager.create(MedicalRecordEntity, {
          appointment_id: id,
          examined_by: user.sub,
          examination_notes: dto.examination_notes,
          treatment_notes: dto.treatment_notes ?? null,
          examined_at: new Date(),
        });
        const saved = await manager.save(record);

        if (dto.diagnoses?.length) {
          const diagnoses = dto.diagnoses.map((diagnosis) =>
            manager.create(DiagnosisEntity, {
              medical_record_id: saved.id,
              name: diagnosis.name,
              description: diagnosis.description ?? null,
              severity: diagnosis.severity ?? null,
            }),
          );
          await manager.save(diagnoses);
        }

        return this.recordDetails(manager, user, id, true);
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.medical_records.already_exists'),
        );
      }
      throw error;
    }
  }

  async update(
    user: MedicalRecordViewer,
    id: string,
    dto: UpdateRecordDto,
  ): Promise<MedicalRecordView> {
    const changes: Partial<MedicalRecordEntity> = {};

    if (dto.examination_notes !== undefined) {
      changes.examination_notes = dto.examination_notes;
    }
    if (dto.treatment_notes !== undefined) {
      changes.treatment_notes = dto.treatment_notes ?? null;
    }
    if (!Object.keys(changes).length) {
      throw new BadRequestException(
        this.i18n.t('errors.medical_records.no_editable_fields'),
      );
    }

    return this.db.transaction(async (manager) => {
      await this.lookup(manager, user, id, true);
      await manager.update(MedicalRecordEntity, id, changes);
      return this.recordDetails(manager, user, id);
    });
  }

  async diagnoses(
    user: MedicalRecordViewer,
    id: string,
  ): Promise<DiagnosisView[]> {
    // Check access to the parent record before reading any diagnoses.
    await this.lookup(this.db.manager, user, id);
    const rows = await this.db.manager.find(DiagnosisEntity, {
      where: { medical_record_id: id },
      order: { id: 'ASC' },
    });
    return rows.map(diagnosisView);
  }

  addDiagnosis(
    user: MedicalRecordViewer,
    id: string,
    dto: CreateDiagnosisDto,
  ): Promise<DiagnosisView> {
    return this.db.transaction(async (manager) => {
      await this.lookup(manager, user, id, true);
      const diagnosis = manager.create(DiagnosisEntity, {
        medical_record_id: id,
        name: dto.name,
        description: dto.description ?? null,
        severity: dto.severity ?? null,
      });
      return diagnosisView(await manager.save(diagnosis));
    });
  }

  private async writableDiagnosis(
    manager: EntityManager,
    user: MedicalRecordViewer,
    id: string,
  ): Promise<DiagnosisEntity> {
    const diagnosis = await manager.findOneBy(DiagnosisEntity, { id });
    if (!diagnosis) {
      throw new NotFoundException(this.i18n.t('errors.diagnoses.not_found'));
    }

    await this.lookup(manager, user, diagnosis.medical_record_id, true);
    return diagnosis;
  }

  async updateDiagnosis(
    user: MedicalRecordViewer,
    id: string,
    dto: UpdateDiagnosisDto,
  ): Promise<DiagnosisView> {
    const changes: Partial<DiagnosisEntity> = {};

    if (dto.name !== undefined) {
      changes.name = dto.name;
    }
    if (dto.description !== undefined) {
      changes.description = dto.description ?? null;
    }
    if (dto.severity !== undefined) {
      changes.severity = dto.severity ?? null;
    }
    if (!Object.keys(changes).length) {
      throw new BadRequestException(
        this.i18n.t('errors.diagnoses.no_editable_fields'),
      );
    }

    return this.db.transaction(async (manager) => {
      const diagnosis = await this.writableDiagnosis(manager, user, id);
      await manager.update(DiagnosisEntity, { id }, changes);

      return diagnosisView({
        id: diagnosis.id,
        medical_record_id: diagnosis.medical_record_id,
        name: changes.name ?? diagnosis.name,
        description:
          changes.description !== undefined
            ? changes.description
            : diagnosis.description,
        severity:
          changes.severity !== undefined
            ? changes.severity
            : diagnosis.severity,
      });
    });
  }

  async deleteDiagnosis(user: MedicalRecordViewer, id: string): Promise<void> {
    await this.db.transaction(async (manager) => {
      const diagnosis = await this.writableDiagnosis(manager, user, id);
      await manager.delete(DiagnosisEntity, { id: diagnosis.id });
    });
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code === '23505';
  }
}
