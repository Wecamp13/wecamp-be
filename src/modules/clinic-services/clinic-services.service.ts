import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import type { ClinicServiceResponseDto } from './dto/clinic-service-response.dto.js';
import type { ClinicServicesQueryDto } from './dto/clinic-services-query.dto.js';
import { ClinicServiceEntity } from './entities/clinic-service.entity.js';

@Injectable()
export class ClinicServicesService {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,
    @InjectRepository(ClinicServiceEntity)
    private readonly clinicServices: Repository<ClinicServiceEntity>,
    private readonly i18n: I18nService,
  ) {}

  async findActiveByClinic(
    clinicId: string,
    { page, limit }: ClinicServicesQueryDto,
  ): Promise<PaginationResult<ClinicServiceResponseDto>> {
    const clinic = await this.clinics.findOneBy({ id: clinicId });

    if (!clinic) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const [services, total] = await this.clinicServices.findAndCount({
      where: { clinic_id: clinicId, is_active: true },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      items: services.map((service) => this.toResponseDto(service)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findActiveOneByClinic(
    clinicId: string,
    serviceId: string,
  ): Promise<ClinicServiceResponseDto> {
    const clinic = await this.clinics.findOneBy({ id: clinicId });

    if (!clinic || !clinic.is_active) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.clinic_not_found'),
      );
    }

    const service = await this.clinicServices.findOneBy({
      id: serviceId,
      clinic_id: clinicId,
    });

    if (!service || !service.is_active) {
      throw new NotFoundException(
        this.i18n.t('errors.clinic_services.service_not_found'),
      );
    }

    return this.toResponseDto(service);
  }

  private toResponseDto(
    service: ClinicServiceEntity,
  ): ClinicServiceResponseDto {
    return {
      id: service.id,
      clinic_id: service.clinic_id,
      name: service.name,
      description: service.description,
      price: Number(service.price),
      duration_minutes: service.duration_minutes,
      is_active: service.is_active,
      created_at: service.created_at,
      updated_at: service.updated_at,
    };
  }
}
