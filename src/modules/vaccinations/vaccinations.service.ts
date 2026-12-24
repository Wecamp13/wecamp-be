import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { QueryVaccinationDto } from './dto/query-vaccination.dto.js';
import type {
  VaccinationListDto,
  VaccinationListItemDto,
} from './dto/vaccination-list-item.dto.js';
import { VaccinationRecordEntity } from './entities/vaccination-record.entity.js';
import {
  applyVaccinationScope,
  type VaccinationViewer,
} from './vaccination-scope.js';

@Injectable()
export class VaccinationsService {
  constructor(
    @InjectRepository(VaccinationRecordEntity)
    private readonly records: Repository<VaccinationRecordEntity>,
    private readonly i18n: I18nService,
  ) {}
  async findAll(
    viewer: VaccinationViewer,
    query: QueryVaccinationDto,
  ): Promise<VaccinationListDto> {
    const { page, limit, from_date, to_date, sort_by, sort_order } = query;
    if (from_date && to_date && from_date > to_date)
      throw new BadRequestException(
        this.i18n.t('validation.vaccinations.date_range'),
      );
    const qb = this.records
      .createQueryBuilder('v')
      .withDeleted()
      .innerJoin('v.pet', 'pet');
    applyVaccinationScope(qb, viewer, query.scope, this.i18n);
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
    qb.leftJoin('v.recorded_by_clinic', 'clinic')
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
      ])
      .orderBy('v.' + sort_by, sort_order, 'NULLS LAST')
      .addOrderBy('v.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);
    const [rows, total] = await Promise.all([qb.getMany(), count.getCount()]);
    const items = rows.map(
      ({
        id,
        pet,
        vaccine_name,
        administered_at,
        next_due_at,
        source,
        administering_clinic_name,
        recorded_by_clinic: clinic,
      }): VaccinationListItemDto => ({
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
        recorded_by_clinic: clinic
          ? { id: clinic.id, name: clinic.name }
          : null,
      }),
    );
    return {
      items,
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }
}
