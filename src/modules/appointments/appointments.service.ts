import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { In, QueryFailedError } from 'typeorm';
import type { Repository } from 'typeorm';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import type { AppointmentTransitionEvent } from './appointment-transition.service.js';
import { AppointmentTransitionService } from './appointment-transition.service.js';
import type { AppointmentDto } from './dto/appointment-response.dto.js';
import type { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  AppointmentStatusEnum,
} from './enums/appointment-status.enum.js';

export const APPOINTMENT_DUPLICATE = 'APPOINTMENT_DUPLICATE';
export const CLINIC_INACTIVE = 'CLINIC_INACTIVE';
export const SERVICE_NOT_IN_CLINIC = 'SERVICE_NOT_IN_CLINIC';
export const SERVICE_INACTIVE = 'SERVICE_INACTIVE';

const UNIQUE_VIOLATION = '23505';
const DUPLICATE_INDEX = 'UQ_appointments_active_pet_clinic_date';

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
    private readonly transitions: AppointmentTransitionService,
    private readonly i18n: I18nService,
  ) {}

  async create(
    requesterId: string,
    dto: CreateAppointmentDto,
  ): Promise<AppointmentDto> {
    let event!: AppointmentTransitionEvent;
    try {
      event = await this.appointments.manager.transaction(async (manager) => {
        // Another customer's pet is reported as missing so its existence is not revealed.
        const ownsPet = await manager.exists(PetEntity, {
          where: { id: dto.pet_id, owner_user_id: requesterId },
        });
        if (!ownsPet) throw this.notFound('errors.appointments.pet_not_found');

        // Shared locks: an admin cannot deactivate the clinic or the service until
        // this booking commits, while other bookings can still read both rows.
        const clinic = await manager.findOne(ClinicEntity, {
          select: { id: true, is_active: true },
          where: { id: dto.clinic_id },
          lock: { mode: 'pessimistic_read' },
        });
        if (!clinic) {
          throw this.notFound('errors.appointments.clinic_not_found');
        }
        if (!clinic.is_active) {
          throw this.unprocessable(
            'errors.appointments.clinic_inactive',
            CLINIC_INACTIVE,
          );
        }

        const service = await manager.findOne(ClinicServiceEntity, {
          where: { id: dto.clinic_service_id, clinic_id: dto.clinic_id },
          lock: { mode: 'pessimistic_read' },
        });
        if (!service) {
          throw this.unprocessable(
            'errors.appointments.service_not_in_clinic',
            SERVICE_NOT_IN_CLINIC,
          );
        }
        if (!service.is_active) {
          throw this.unprocessable(
            'errors.appointments.service_inactive',
            SERVICE_INACTIVE,
          );
        }

        // Fast path for the common case. Two concurrent requests can both pass this
        // check; the partial unique index then rejects the second insert.
        const duplicate = await manager.exists(AppointmentEntity, {
          where: {
            pet_id: dto.pet_id,
            clinic_id: dto.clinic_id,
            appointment_date: dto.appointment_date,
            status: In([...ACTIVE_APPOINTMENT_STATUSES]),
          },
        });
        if (duplicate) throw this.duplicate();

        const inserted = await manager.insert(AppointmentEntity, {
          pet_id: dto.pet_id,
          clinic_id: dto.clinic_id,
          clinic_service_id: service.id,
          requested_by: requesterId,
          appointment_date: dto.appointment_date,
          service_name_snapshot: service.name,
          service_price_snapshot: service.price,
          service_duration_snapshot: service.duration_minutes,
          symptoms: dto.symptoms ?? null,
          notes: dto.notes ?? null,
          status: AppointmentStatusEnum.PENDING,
        });
        const appointmentId = (inserted.identifiers[0] as { id: string }).id;
        return this.transitions.recordInitialStatus(
          manager,
          appointmentId,
          requesterId,
        );
      });
    } catch (error) {
      if (this.isDuplicateViolation(error)) throw this.duplicate();
      throw error;
    }

    await this.transitions.runAfterCommit(event);
    return this.findDto(event.appointmentId);
  }

  private async findDto(id: string): Promise<AppointmentDto> {
    const appointment = await this.appointments.findOneOrFail({
      where: { id },
      relations: {
        pet: true,
        clinic: true,
        clinic_service: true,
        requester: true,
        reviewer: true,
      },
      // Keep showing the pet, clinic or service if it is soft-deleted later.
      withDeleted: true,
    });
    return this.toDto(appointment);
  }

  private toDto(appointment: AppointmentEntity): AppointmentDto {
    const { pet, clinic, clinic_service, requester, reviewer } = appointment;
    return {
      id: appointment.id,
      status: appointment.status,
      appointment_date: appointment.appointment_date,
      symptoms: appointment.symptoms,
      notes: appointment.notes,
      service_name_snapshot: appointment.service_name_snapshot,
      service_price_snapshot:
        appointment.service_price_snapshot === null
          ? null
          : Number(appointment.service_price_snapshot),
      service_duration_snapshot: appointment.service_duration_snapshot,
      rejection_reason: appointment.rejection_reason,
      cancellation_reason: appointment.cancellation_reason,
      reviewed_at: appointment.reviewed_at,
      created_at: appointment.created_at,
      updated_at: appointment.updated_at,
      pet: { id: pet.id, name: pet.name, species: pet.species },
      clinic: { id: clinic.id, name: clinic.name },
      clinic_service: clinic_service
        ? { id: clinic_service.id, name: clinic_service.name }
        : null,
      requested_by: { id: requester.id, full_name: requester.full_name },
      reviewed_by: reviewer
        ? { id: reviewer.id, full_name: reviewer.full_name }
        : null,
    };
  }

  private isDuplicateViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError = error.driverError as
      { code?: string; constraint?: string } | undefined;
    return (
      driverError?.code === UNIQUE_VIOLATION &&
      driverError.constraint === DUPLICATE_INDEX
    );
  }

  private duplicate() {
    return new ConflictException({
      message: this.i18n.t('errors.appointments.duplicate'),
      error: APPOINTMENT_DUPLICATE,
    });
  }

  private unprocessable(key: string, error: string) {
    return new UnprocessableEntityException({
      message: this.i18n.t(key),
      error,
    });
  }

  private notFound(key: string) {
    return new NotFoundException(this.i18n.t(key));
  }
}
