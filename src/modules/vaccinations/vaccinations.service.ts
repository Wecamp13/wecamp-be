import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import {
  QueryFailedError,
  type Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { MedicalRecordEntity } from '../medical-records/entities/medical-record.entity.js';
import type { CreateVaccinationDto } from './dto/create-vaccination.dto.js';
import type { UpdateVaccinationDto } from './dto/update-vaccination.dto.js';
import type { VaccinationWriteDto } from './dto/vaccination-write-response.dto.js';
import { VaccinationSource } from './enums/vaccination-source.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum } from '../appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import type {
  QueryPetVaccinationHistoryDto,
  QueryVaccinationDto,
} from './dto/query-vaccination.dto.js';
import type { VaccinationDetailsDto } from './dto/vaccination-details.dto.js';
import type {
  VaccinationListDto,
  PetVaccinationHistoryDto,
  VaccinationHistoryItemDto,
  VaccinationListItemDto,
} from './dto/vaccination-list-item.dto.js';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import {
  applyVaccinationScope,
  resolveVaccinationRole,
  vaccinationPermissions,
  vaccinationWriteCriteria,
  type VaccinationViewer,
} from './vaccination-scope.js';

@Injectable()
export class VaccinationsService {
  constructor(
    @InjectRepository(VaccinationRecordEntity)
    private readonly records: Repository<VaccinationRecordEntity>,
    @InjectRepository(PetEntity)
    private readonly pets: Repository<PetEntity>,
    private readonly i18n: I18nService,
  ) {}

  async create(
    viewer: VaccinationViewer,
    petId: string,
    scope: QueryVaccinationDto['scope'],
    dto: Readonly<CreateVaccinationDto>,
  ): Promise<VaccinationWriteDto> {
    const role = resolveVaccinationRole(viewer, scope, this.i18n);
    const { medical_record_id: recordId, administered_at, next_due_at } = dto;
    if (role === RoleEnum.CUSTOMER && recordId)
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.record_forbidden'),
      );
    if (role === RoleEnum.CLINIC_ADMIN && !recordId)
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.record_required'),
      );
    if (recordId && dto.administering_clinic_name !== undefined)
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.clinic_derived'),
      );

    const context = await this.creationContext(
      role,
      viewer.sub,
      petId,
      recordId,
    );
    this.validateDates(administered_at, next_due_at, context.date_of_birth);

    const source = {
      [RoleEnum.CUSTOMER]: VaccinationSource.SELF_REPORTED,
      [RoleEnum.CLINIC_ADMIN]: VaccinationSource.CLINIC_RECORDED,
      [RoleEnum.ADMIN]: VaccinationSource.ADMIN_RECORDED,
    }[role];
    const fields = {
      pet_id: context.pet_id,
      medical_record_id: recordId ?? null,
      recorded_by_clinic_id:
        role === RoleEnum.CLINIC_ADMIN ? context.clinic_id : null,
      administering_clinic_name:
        context.clinic_name || dto.administering_clinic_name || null,
      vaccine_name: dto.vaccine_name,
      administered_at,
      next_due_at: next_due_at ?? null,
      batch_number: dto.batch_number || null,
      notes: dto.notes || null,
      source,
    };
    try {
      const result = await this.records.insert({
        ...fields,
        created_by_user_id: viewer.sub,
      });
      const { id, created_at, updated_at } = result.generatedMaps[0];
      return { ...fields, id, created_at, updated_at };
    } catch (error) {
      this.rethrowWriteError(error);
    }
  }

  private validateDates(
    administered: string,
    due: string | null | undefined,
    birth: string | null,
  ) {
    if (administered > todayInAppTimezone() || (birth && administered < birth))
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.invalid_date'),
      );
    if (due && due <= administered)
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.invalid_due_date'),
      );
  }

  private rethrowWriteError(error: unknown): never {
    if (error instanceof QueryFailedError) {
      const driver = error.driverError as {
        code?: string;
        constraint?: string;
      };
      if (
        driver.code === '23505' &&
        driver.constraint === 'uq_vaccination_active_pet_vaccine_date'
      )
        throw new ConflictException(
          this.i18n.t('errors.vaccinations.duplicate'),
        );
    }
    throw error;
  }

  private async creationContext(
    role: RoleEnum,
    userId: string,
    petId: string,
    recordId?: string,
  ) {
    if (!recordId) {
      const pet = await this.pets.findOne({
        select: { id: true, date_of_birth: true },
        where:
          role === RoleEnum.CUSTOMER
            ? { id: petId, owner_user_id: userId }
            : { id: petId },
      });
      if (!pet)
        throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
      return {
        pet_id: pet.id,
        date_of_birth: pet.date_of_birth,
        clinic_id: null,
        clinic_name: null,
      };
    }

    // The appointment determines both the pet and the clinic, never the request body.
    const record = this.records.manager
      .createQueryBuilder(MedicalRecordEntity, 'r')
      .innerJoin('r.appointment', 'a')
      .innerJoin('a.pet', 'pet')
      .innerJoin('a.clinic', 'clinic')
      .where('r.id = :recordId', { recordId });
    if (role === RoleEnum.CLINIC_ADMIN)
      record.innerJoin(
        ClinicAdminEntity,
        'ca',
        'ca.clinic_id = a.clinic_id AND ca.user_id = :userId',
        { userId },
      );
    const context = await record
      .select([
        'pet.id AS pet_id',
        'pet.date_of_birth::text AS date_of_birth',
        'clinic.id AS clinic_id',
        'clinic.name AS clinic_name',
        'clinic.is_active AS is_active',
      ])
      .getRawOne<{
        pet_id: string;
        date_of_birth: string | null;
        clinic_id: string;
        clinic_name: string;
        is_active: boolean;
      }>();
    if (!context)
      throw new NotFoundException(
        this.i18n.t('errors.medical_records.not_found'),
      );
    if (context.pet_id !== petId.toLowerCase())
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.pet_mismatch'),
      );
    if (role === RoleEnum.CLINIC_ADMIN && !context.is_active)
      throw new ForbiddenException(
        this.i18n.t('errors.vaccinations.clinic_inactive'),
      );
    return context;
  }

  private scopedRecords(
    viewer: VaccinationViewer,
    scope: QueryVaccinationDto['scope'],
  ) {
    const qb = this.records
      .createQueryBuilder('v')
      .withDeleted()
      .innerJoin('v.pet', 'pet');
    const role = applyVaccinationScope(qb, viewer, scope, this.i18n);
    return { qb, role };
  }

  async findOne(
    viewer: VaccinationViewer,
    id: string,
    scope: QueryVaccinationDto['scope'],
  ): Promise<VaccinationDetailsDto> {
    const { qb, role } = this.scopedRecords(viewer, scope);
    const { record } = await this.loadRecord(qb, id);
    return {
      ...this.toSummary(record),
      medical_record_id: record.medical_record_id,
      batch_number: record.batch_number,
      notes: record.notes,
      created_at: record.created_at,
      updated_at: record.updated_at,
      ...vaccinationPermissions(role, viewer.sub, record),
    };
  }

  private async loadRecord(
    qb: SelectQueryBuilder<VaccinationRecordEntity>,
    id: string,
  ) {
    const { entities, raw } = await this.selectSummary(qb)
      .addSelect([
        'pet.deleted_at',
        'pet.date_of_birth',
        'clinic.is_active',
        'clinic.deleted_at',
        'v.recorded_by_clinic_id',
        'v.medical_record_id',
        'v.batch_number',
        'v.notes',
        'v.created_at',
        'v.updated_at',
        'v.created_by_user_id',
      ])
      // Preserve PostgreSQL microseconds for the conditional update.
      .addSelect('v.updated_at::text', 'version')
      .andWhere('v.id = :id', { id })
      .getRawAndEntities<{ version: string }>();
    const [record] = entities;
    if (!record)
      throw new NotFoundException(this.i18n.t('errors.vaccinations.not_found'));
    return { record, version: raw[0].version };
  }

  async update(
    viewer: VaccinationViewer,
    id: string,
    scope: QueryVaccinationDto['scope'],
    dto: Readonly<UpdateVaccinationDto>,
  ): Promise<VaccinationWriteDto> {
    const { qb, role } = this.scopedRecords(viewer, scope);
    if (!Object.values(dto).some((value) => value !== undefined))
      throw new BadRequestException(
        this.i18n.t('errors.vaccinations.empty_update'),
      );

    const loadEditable = async () => {
      const snapshot = await this.loadRecord(
        this.scopedRecords(viewer, scope).qb,
        id,
      );
      if (!vaccinationPermissions(role, viewer.sub, snapshot.record).can_edit)
        throw new ForbiddenException(
          this.i18n.t('errors.vaccinations.update_forbidden'),
        );
      return snapshot;
    };
    const { record, version } = await loadEditable();
    const changes = this.updateFields(dto, record);
    const editable = qb.select('v.id').andWhere('v.id = :id', { id });
    if (role === RoleEnum.CLINIC_ADMIN)
      editable
        .innerJoin('v.recorded_by_clinic', 'clinic')
        .andWhere(
          'pet.deleted_at IS NULL AND clinic.is_active = TRUE AND clinic.deleted_at IS NULL',
        );

    const update = this.records
      .createQueryBuilder()
      .update()
      .set(changes)
      .where(`id IN (${editable.getQuery()})`, editable.getParameters())
      .andWhere(vaccinationWriteCriteria(role, viewer.sub))
      .andWhere('deleted_at IS NULL AND updated_at = :version', { version })
      .returning(
        'id, pet_id, medical_record_id, recorded_by_clinic_id, source, vaccine_name, administered_at::text AS administered_at, next_due_at::text AS next_due_at, batch_number, administering_clinic_name, notes, created_at, updated_at',
      );
    const result = await update
      .execute()
      .catch((error: unknown) => this.rethrowWriteError(error));
    if (!result.affected) {
      // Distinguish a delete or permission change from a concurrent edit.
      await loadEditable();
      throw new ConflictException(
        this.i18n.t('errors.vaccinations.concurrent_update'),
      );
    }
    return result.raw[0] as VaccinationWriteDto;
  }

  private updateFields(
    dto: Readonly<UpdateVaccinationDto>,
    record: VaccinationRecordEntity,
  ) {
    const changes: Partial<VaccinationRecordEntity> = {};
    if (dto.vaccine_name !== undefined) changes.vaccine_name = dto.vaccine_name;
    if (dto.notes !== undefined) changes.notes = dto.notes || null;
    if (dto.batch_number !== undefined)
      changes.batch_number = dto.batch_number || null;
    if (dto.administering_clinic_name !== undefined) {
      if (
        record.medical_record_id ||
        record.recorded_by_clinic_id ||
        record.source === VaccinationSource.CLINIC_RECORDED
      )
        throw new BadRequestException(
          this.i18n.t('errors.vaccinations.clinic_locked'),
        );
      changes.administering_clinic_name = dto.administering_clinic_name || null;
    }
    if (dto.administered_at !== undefined || dto.next_due_at !== undefined) {
      const administered = dto.administered_at ?? record.administered_at;
      if (dto.administered_at !== undefined)
        changes.administered_at = administered;
      if (dto.next_due_at !== undefined) changes.next_due_at = dto.next_due_at;
      else if (administered !== record.administered_at)
        changes.next_due_at = null;
      this.validateDates(
        administered,
        changes.next_due_at === undefined
          ? record.next_due_at
          : changes.next_due_at,
        record.pet.date_of_birth,
      );
    }
    return changes;
  }

  async remove(
    viewer: VaccinationViewer,
    id: string,
    scope: QueryVaccinationDto['scope'],
  ): Promise<void> {
    const { qb, role } = this.scopedRecords(viewer, scope);
    const visible = qb.select('v.id').andWhere('v.id = :id', { id });
    const result = await this.records
      .createQueryBuilder()
      .softDelete()
      .where(`id IN (${visible.getQuery()})`, visible.getParameters())
      .andWhere(vaccinationWriteCriteria(role, viewer.sub))
      .execute();
    if (result.affected) return;

    // Only distinguish read-only records from missing ones within the same scope.
    if (await visible.getRawOne())
      throw new ForbiddenException(
        this.i18n.t('errors.vaccinations.delete_forbidden'),
      );
    throw new NotFoundException(this.i18n.t('errors.vaccinations.not_found'));
  }

  async findHistoryByPet(
    viewer: VaccinationViewer,
    petId: string,
    query: QueryPetVaccinationHistoryDto,
  ): Promise<PetVaccinationHistoryDto> {
    const { qb, role } = this.scopedRecords(viewer, query.scope);
    qb.andWhere('v.pet_id = :petId', { petId });

    const pet = this.pets
      .createQueryBuilder('p')
      .where('p.id = :petId', { petId });
    if (role === RoleEnum.CUSTOMER) {
      pet.andWhere('p.owner_user_id = :userId', { userId: viewer.sub });
    } else {
      pet.withDeleted();
    }
    if (role === RoleEnum.CLINIC_ADMIN) {
      // A booking grants access to an empty history, never to another clinic's records.
      const booking = pet
        .subQuery()
        .select('1')
        .from(AppointmentEntity, 'a')
        .innerJoin(ClinicAdminEntity, 'ca', 'ca.clinic_id = a.clinic_id')
        .where('ca.user_id = :userId AND a.pet_id = p.id')
        .andWhere('a.status IN (:...statuses)')
        .getQuery();
      const history = qb.clone().select('1');
      pet.andWhere(`(EXISTS ${booking} OR EXISTS (${history.getQuery()}))`, {
        ...history.getParameters(),
        userId: viewer.sub,
        statuses: [
          AppointmentStatusEnum.CONFIRMED,
          AppointmentStatusEnum.COMPLETED,
        ],
      });
    }
    const profile = await pet
      .select(['p.id', 'p.name', 'p.species', 'p.avatar_url'])
      .getOne();
    if (!profile)
      throw new NotFoundException(this.i18n.t('errors.pets.not_found'));
    const { rows, meta } = await this.paginate(
      this.selectHistory(qb),
      query.page,
      query.limit,
      'administered_at',
      'DESC',
    );
    return {
      pet: this.toPetSummary(profile),
      items: rows.map((row) => this.toHistoryItem(row)),
      meta,
    };
  }

  async findAll(
    viewer: VaccinationViewer,
    query: QueryVaccinationDto,
  ): Promise<VaccinationListDto> {
    const { page, limit, from_date, to_date, sort_by, sort_order } = query;
    if (from_date && to_date && from_date > to_date)
      throw new BadRequestException(
        this.i18n.t('validation.vaccinations.date_range'),
      );
    const { qb } = this.scopedRecords(viewer, query.scope);
    if (query.pet_id) qb.andWhere('v.pet_id = :petId', { petId: query.pet_id });
    if (query.clinic_id)
      qb.andWhere('v.recorded_by_clinic_id = :clinicId', {
        clinicId: query.clinic_id,
      });
    if (query.source)
      qb.andWhere('v.source = :source', { source: query.source });
    if (from_date)
      qb.andWhere('v.administered_at >= :from', { from: from_date });
    if (to_date) qb.andWhere('v.administered_at <= :to', { to: to_date });
    if (query.search) {
      const escaped = query.search.replace(/[\\%_]/g, '\\$&');
      qb.andWhere('(v.vaccine_name ILIKE :term OR pet.name ILIKE :term)', {
        term: '%' + escaped + '%',
      });
    }
    const { rows, meta } = await this.paginate(
      this.selectSummary(qb),
      page,
      limit,
      sort_by,
      sort_order,
    );
    return { items: rows.map((row) => this.toSummary(row)), meta };
  }

  private async paginate(
    qb: SelectQueryBuilder<VaccinationRecordEntity>,
    page: number,
    limit: number,
    sort_by: QueryVaccinationDto['sort_by'],
    sort_order: QueryVaccinationDto['sort_order'],
  ) {
    const count = qb.clone();
    qb.orderBy('v.' + sort_by, sort_order, 'NULLS LAST')
      .addOrderBy('v.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);
    const [rows, total] = await Promise.all([qb.getMany(), count.getCount()]);
    return {
      rows,
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  private selectSummary(qb: SelectQueryBuilder<VaccinationRecordEntity>) {
    return this.selectHistory(qb).addSelect([
      'pet.id',
      'pet.name',
      'pet.species',
      'pet.avatar_url',
    ]);
  }

  private selectHistory(qb: SelectQueryBuilder<VaccinationRecordEntity>) {
    return qb
      .leftJoin('v.recorded_by_clinic', 'clinic')
      .select([
        'v.id',
        'v.vaccine_name',
        'v.administered_at',
        'v.next_due_at',
        'v.source',
        'v.administering_clinic_name',
        'clinic.id',
        'clinic.name',
      ]);
  }

  private toPetSummary({ id, name, species, avatar_url }: PetEntity) {
    return { id, name, species, avatar_url };
  }

  private toSummary(row: VaccinationRecordEntity) {
    return {
      ...this.toHistoryItem(row),
      pet: this.toPetSummary(row.pet),
    } satisfies VaccinationListItemDto;
  }

  private toHistoryItem({
    id,
    vaccine_name,
    administered_at,
    next_due_at,
    source,
    administering_clinic_name,
    recorded_by_clinic: clinic,
  }: VaccinationRecordEntity) {
    return {
      id,
      vaccine_name,
      administered_at,
      next_due_at,
      source,
      administering_clinic_name,
      recorded_by_clinic: clinic ? { id: clinic.id, name: clinic.name } : null,
    } satisfies VaccinationHistoryItemDto;
  }
}
