import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import type { QueryVaccinationDto } from './dto/query-vaccination.dto.js';
import type { VaccinationDetailsDto } from './dto/vaccination-details.dto.js';
import type {
  VaccinationListDto,
  VaccinationListItemDto,
} from './dto/vaccination-list-item.dto.js';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import {
  applyVaccinationScope,
  vaccinationPermissions,
  vaccinationWriteCriteria,
  type VaccinationViewer,
} from './vaccination-scope.js';

@Injectable()
export class VaccinationsService {
  constructor(
    @InjectRepository(VaccinationRecordEntity)
    private readonly records: Repository<VaccinationRecordEntity>,
    private readonly i18n: I18nService,
  ) {}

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
    const record = await this.selectSummary(qb)
      .addSelect([
        'v.medical_record_id',
        'v.batch_number',
        'v.notes',
        'v.created_at',
        'v.updated_at',
        'v.created_by_user_id',
      ])
      .andWhere('v.id = :id', { id })
      .getOne();
    if (!record)
      throw new NotFoundException(this.i18n.t('errors.vaccinations.not_found'));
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
    const count = qb.clone();
    this.selectSummary(qb)
      .orderBy('v.' + sort_by, sort_order, 'NULLS LAST')
      .addOrderBy('v.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);
    const [rows, total] = await Promise.all([qb.getMany(), count.getCount()]);
    return {
      items: rows.map((row) => this.toSummary(row)),
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  private selectSummary(qb: SelectQueryBuilder<VaccinationRecordEntity>) {
    return qb
      .leftJoin('v.recorded_by_clinic', 'clinic')
      .select([
        'v.id',
        'v.vaccine_name',
        'v.administered_at',
        'v.next_due_at',
        'v.source',
        'v.administering_clinic_name',
        'pet.id',
        'pet.name',
        'pet.species',
        'pet.avatar_url',
        'clinic.id',
        'clinic.name',
      ]);
  }

  private toSummary({
    id,
    pet,
    vaccine_name,
    administered_at,
    next_due_at,
    source,
    administering_clinic_name,
    recorded_by_clinic: clinic,
  }: VaccinationRecordEntity) {
    return {
      id,
      pet: {
        id: pet.id,
        name: pet.name,
        species: pet.species,
        avatar_url: pet.avatar_url,
      },
      vaccine_name,
      administered_at,
      next_due_at,
      source,
      administering_clinic_name,
      recorded_by_clinic: clinic ? { id: clinic.id, name: clinic.name } : null,
    } satisfies VaccinationListItemDto;
  }
}
