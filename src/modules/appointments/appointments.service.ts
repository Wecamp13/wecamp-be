import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { In, Not, QueryFailedError } from 'typeorm';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import type { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { ClinicServiceEntity } from '../clinic-services/entities/clinic-service.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import type { AppointmentTransitionEvent } from './appointment-transition.service.js';
import {
  AppointmentTransitionService,
  CLINIC_INACTIVE,
} from './appointment-transition.service.js';
import {
  CANCELLER_ROLES,
  COMPLETER_ROLES,
  REVIEWER_ROLES,
} from './appointment-transitions.js';
import type { AppointmentViewer } from './appointment-scope.js';
import { applyAppointmentScope } from './appointment-scope.js';
import type {
  AppointmentDto,
  AppointmentStatusHistoryDto,
} from './dto/appointment-response.dto.js';
import type { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import type {
  AppointmentSortField,
  QueryAppointmentDto,
} from './dto/query-appointment.dto.js';
import type { UpdateAppointmentDto } from './dto/update-appointment.dto.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  AppointmentStatusEnum,
} from './enums/appointment-status.enum.js';

export const APPOINTMENT_DUPLICATE = 'APPOINTMENT_DUPLICATE';
export const SERVICE_NOT_IN_CLINIC = 'SERVICE_NOT_IN_CLINIC';
export const SERVICE_INACTIVE = 'SERVICE_INACTIVE';
export const APPOINTMENT_NOT_PENDING = 'APPOINTMENT_NOT_PENDING';

// orderBy does not escape its argument, so the sort column always comes from
// this table, never from the query string, even if a caller skips the DTO.
const SORT_COLUMNS: Record<AppointmentSortField, string> = {
  appointment_date: 'appointment.appointment_date',
  created_at: 'appointment.created_at',
  status: 'appointment.status',
};

const UNIQUE_VIOLATION = '23505';
const DUPLICATE_INDEX = 'UQ_appointments_active_pet_clinic_date';

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
    @InjectRepository(AppointmentStatusHistoryEntity)
    private readonly statusHistories: Repository<AppointmentStatusHistoryEntity>,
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

  /**
   * Lets the customer who booked a PENDING request change its pet, service,
   * date, symptoms or notes. The clinic stays the same: to book elsewhere the
   * customer cancels and creates a new request. A sent field is checked like on
   * create; an omitted one keeps its value. Changing the service takes a new
   * snapshot of its name, price and duration. A request at an inactive or
   * soft-deleted clinic cannot be changed. The status does not change, so no
   * status history row is written and no afterCommit hook runs.
   */
  async update(
    id: string,
    actor: AppointmentViewer,
    dto: UpdateAppointmentDto,
  ): Promise<AppointmentDto> {
    // Only CUSTOMER counts: a customer who is also a clinic admin must not edit
    // someone else's request at their clinic. Outside the scope is a 404.
    const owner: AppointmentViewer = {
      sub: actor.sub,
      roles: (actor.roles ?? []).filter((role) => role === RoleEnum.CUSTOMER),
    };
    await this.findOneInScope(id, owner);

    try {
      await this.appointments.manager.transaction(async (manager) => {
        const current = await manager.findOne(AppointmentEntity, {
          where: { id },
        });
        if (!current || current.requested_by !== owner.sub) {
          throw this.notFound('errors.appointments.not_found');
        }
        if (current.status !== AppointmentStatusEnum.PENDING) {
          throw this.notPending();
        }
        await this.transitions.assertClinicOperating(
          manager,
          current.clinic_id,
        );

        const changes: Partial<AppointmentEntity> = {};

        // Resending the current pet changes nothing, so it is not checked again:
        // a pet soft-deleted since the booking must not block editing the notes.
        if (dto.pet_id !== undefined && dto.pet_id !== current.pet_id) {
          // Another customer's pet is reported as missing so its existence is not revealed.
          const ownsPet = await manager.exists(PetEntity, {
            where: { id: dto.pet_id, owner_user_id: owner.sub },
          });
          if (!ownsPet) {
            throw this.notFound('errors.appointments.pet_not_found');
          }
          changes.pet_id = dto.pet_id;
        }

        // Resending the current service keeps its snapshot; only a new one is checked.
        if (
          dto.clinic_service_id !== undefined &&
          dto.clinic_service_id !== current.clinic_service_id
        ) {
          const service = await manager.findOne(ClinicServiceEntity, {
            where: { id: dto.clinic_service_id, clinic_id: current.clinic_id },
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
          changes.clinic_service_id = service.id;
          changes.service_name_snapshot = service.name;
          changes.service_price_snapshot = service.price;
          changes.service_duration_snapshot = service.duration_minutes;
        }

        if (dto.appointment_date !== undefined) {
          changes.appointment_date = dto.appointment_date;
        }
        if (dto.symptoms !== undefined) changes.symptoms = dto.symptoms;
        if (dto.notes !== undefined) changes.notes = dto.notes;

        if (
          changes.pet_id !== undefined ||
          changes.appointment_date !== undefined
        ) {
          // Same rule as on create, without counting this request itself. The
          // partial unique index still catches a concurrent request.
          const duplicate = await manager.exists(AppointmentEntity, {
            where: {
              id: Not(id),
              pet_id: changes.pet_id ?? current.pet_id,
              clinic_id: current.clinic_id,
              appointment_date:
                changes.appointment_date ?? current.appointment_date,
              status: In([...ACTIVE_APPOINTMENT_STATUSES]),
            },
          });
          if (duplicate) throw this.duplicate();
        }

        if (Object.keys(changes).length === 0) return;

        // The status guard keeps this from overwriting a request the clinic
        // approved, rejected or the customer cancelled after it was read.
        const result = await manager
          .createQueryBuilder()
          .update(AppointmentEntity)
          .set(changes)
          .where('id = :id', { id })
          .andWhere('status = :status', {
            status: AppointmentStatusEnum.PENDING,
          })
          .execute();
        if (result.affected !== 1) throw this.notPending();
      });
    } catch (error) {
      if (this.isDuplicateViolation(error)) throw this.duplicate();
      throw error;
    }

    return this.findDto(id);
  }

  async findAll(
    viewer: AppointmentViewer,
    query: QueryAppointmentDto,
  ): Promise<PaginationResult<AppointmentDto>> {
    const { page, limit, sort_by, sort_order } = query;
    // The scope goes in first: the filters below can only narrow it, so a
    // clinic_id or pet_id outside the viewer's scope yields an empty page.
    const qb = applyAppointmentScope(
      this.appointments.createQueryBuilder('appointment'),
      viewer,
    );
    if (query.status) {
      qb.andWhere('appointment.status = :status', { status: query.status });
    }
    if (query.clinic_id) {
      qb.andWhere('appointment.clinic_id = :clinicId', {
        clinicId: query.clinic_id,
      });
    }
    if (query.pet_id) {
      qb.andWhere('appointment.pet_id = :petId', { petId: query.pet_id });
    }
    if (query.from_date) {
      qb.andWhere('appointment.appointment_date >= :fromDate', {
        fromDate: query.from_date,
      });
    }
    if (query.to_date) {
      qb.andWhere('appointment.appointment_date <= :toDate', {
        toDate: query.to_date,
      });
    }

    const sortColumn = SORT_COLUMNS[sort_by];
    if (!sortColumn) throw new Error(`Unsupported sort field: ${sort_by}`);

    // Counted before the joins: no filter uses them, so the count stays a
    // single-table query.
    const countQuery = qb.clone();
    const pageQuery = this.joinResponseRelations(qb)
      .orderBy(sortColumn, sort_order)
      .addOrderBy('appointment.id', 'DESC')
      // Every join is many-to-one, so plain OFFSET/LIMIT pages the rows correctly.
      .offset((page - 1) * limit)
      .limit(limit);
    const [appointments, total] = await Promise.all([
      pageQuery.getMany(),
      countQuery.getCount(),
    ]);

    return {
      items: appointments.map((appointment) => this.toDto(appointment)),
      meta: { total, page, limit, total_pages: Math.ceil(total / limit) },
    };
  }

  async findOne(
    id: string,
    viewer: AppointmentViewer,
  ): Promise<AppointmentDto> {
    return this.toDto(await this.findOneInScope(id, viewer));
  }

  /**
   * Lists the status changes of one appointment the viewer may see, oldest
   * first; the id breaks ties between rows written in the same instant. The
   * first row is the creation (null -> PENDING). Outside the viewer's scope the
   * answer is the same 404 as for a missing appointment. History is written
   * only by the transition service, never through an endpoint.
   */
  async findStatusHistory(
    id: string,
    viewer: AppointmentViewer,
  ): Promise<AppointmentStatusHistoryDto[]> {
    await this.findOneInScope(id, viewer);
    const rows = await this.statusHistories.find({
      select: {
        id: true,
        old_status: true,
        new_status: true,
        reason: true,
        created_at: true,
        changer: { id: true, full_name: true },
      },
      where: { appointment_id: id },
      relations: { changer: true },
      order: { created_at: 'ASC', id: 'ASC' },
      // Keep showing who made a change after their account is soft-deleted.
      withDeleted: true,
    });
    return rows.map((row) => ({
      id: row.id,
      old_status: row.old_status,
      new_status: row.new_status,
      reason: row.reason,
      changed_by: { id: row.changer.id, full_name: row.changer.full_name },
      created_at: row.created_at,
    }));
  }

  /**
   * Approves a pending request: PENDING -> CONFIRMED, with reviewed_by,
   * reviewed_at and a status history row written in one transaction by the
   * transition service, which also runs the afterCommit hook once it commits.
   * Refused for the reviewer's own booking and for a date that has passed.
   */
  async approve(id: string, actor: AppointmentViewer): Promise<AppointmentDto> {
    return this.changeStatus(
      id,
      actor,
      REVIEWER_ROLES,
      AppointmentStatusEnum.CONFIRMED,
    );
  }

  /**
   * Rejects a pending request: PENDING -> REJECTED. Like approve, and the
   * trimmed reason is stored both as rejection_reason and as the reason of the
   * status history row.
   */
  async reject(
    id: string,
    actor: AppointmentViewer,
    reason: string,
  ): Promise<AppointmentDto> {
    return this.changeStatus(
      id,
      actor,
      REVIEWER_ROLES,
      AppointmentStatusEnum.REJECTED,
      reason,
    );
  }

  /**
   * Cancels an appointment: PENDING or CONFIRMED -> CANCELLED. The requesting
   * customer may cancel from either status, a CLINIC_ADMIN only a CONFIRMED
   * appointment of a clinic assigned to them (a PENDING one is rejected with a
   * reason instead), and an ADMIN any of them. The trimmed reason, or null, is
   * stored as cancellation_reason and as the reason of the status history row.
   */
  async cancel(
    id: string,
    actor: AppointmentViewer,
    reason?: string | null,
  ): Promise<AppointmentDto> {
    return this.changeStatus(
      id,
      actor,
      CANCELLER_ROLES,
      AppointmentStatusEnum.CANCELLED,
      reason,
    );
  }

  /**
   * Marks a confirmed appointment as done: CONFIRMED -> COMPLETED, by an ADMIN
   * or a CLINIC_ADMIN of the appointment's clinic. It writes only the status and
   * a status history row; no medical record is created here.
   */
  async complete(
    id: string,
    actor: AppointmentViewer,
  ): Promise<AppointmentDto> {
    return this.changeStatus(
      id,
      actor,
      COMPLETER_ROLES,
      AppointmentStatusEnum.COMPLETED,
    );
  }

  private async changeStatus(
    id: string,
    actor: AppointmentViewer,
    allowedRoles: readonly RoleEnum[],
    toStatus: AppointmentStatusEnum,
    reason?: string | null,
  ): Promise<AppointmentDto> {
    // Only the roles of this endpoint count, for the scope and the transition.
    // A reviewer that is also a CUSTOMER would otherwise find, and review, its
    // own booking at a clinic it does not manage.
    const scoped: AppointmentViewer = {
      sub: actor.sub,
      roles: (actor.roles ?? []).filter((role) =>
        (allowedRoles as readonly string[]).includes(role),
      ),
    };
    // Scope first, so an appointment outside the actor's scope is a 404,
    // never a 409 that would reveal its status.
    await this.findOneInScope(id, scoped);
    await this.transitions.transition(id, toStatus, scoped, reason);
    return this.findDto(id);
  }

  /**
   * Loads one appointment the actor may see, with the related columns the
   * response shows. An appointment outside the actor's scope gets the same 404
   * as a missing one, so its existence is not revealed. Any endpoint that works on a
   * single appointment should look it up here to share these rules.
   *
   * The result is for reading only. Its relations hold just the columns the
   * response shows, and TypeORM takes a foreign key from a loaded relation over
   * the column, so changing clinic_service_id on it and calling save() would
   * keep the old service without an error. To write, use update() by id.
   */
  async findOneInScope(
    id: string,
    actor: AppointmentViewer,
  ): Promise<AppointmentEntity> {
    const qb = applyAppointmentScope(
      this.appointments.createQueryBuilder('appointment'),
      actor,
    ).andWhere('appointment.id = :id', { id });
    const appointment = await this.joinResponseRelations(qb).getOne();
    if (!appointment) throw this.notFound('errors.appointments.not_found');
    return appointment;
  }

  // Only the columns the response shows; a soft-deleted pet or clinic still appears.
  private joinResponseRelations(
    qb: SelectQueryBuilder<AppointmentEntity>,
  ): SelectQueryBuilder<AppointmentEntity> {
    return qb
      .withDeleted()
      .leftJoin('appointment.pet', 'pet')
      .addSelect(['pet.id', 'pet.name', 'pet.species'])
      .leftJoin('appointment.clinic', 'clinic')
      .addSelect(['clinic.id', 'clinic.name'])
      .leftJoin('appointment.clinic_service', 'clinic_service')
      .addSelect(['clinic_service.id', 'clinic_service.name'])
      .leftJoin('appointment.requester', 'requester')
      .addSelect(['requester.id', 'requester.full_name'])
      .leftJoin('appointment.reviewer', 'reviewer')
      .addSelect(['reviewer.id', 'reviewer.full_name']);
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

  private notPending() {
    return new ConflictException({
      message: this.i18n.t('errors.appointments.not_pending'),
      error: APPOINTMENT_NOT_PENDING,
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
