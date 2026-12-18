import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { EntityManager, Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { allowedRolesFor } from './appointment-transitions.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum } from './enums/appointment-status.enum.js';

export const APPOINTMENT_INVALID_TRANSITION = 'APPOINTMENT_INVALID_TRANSITION';

export type TransitionActor = Pick<AuthenticatedUser, 'sub' | 'roles'>;

export interface AppointmentTransitionEvent {
  appointmentId: string;
  fromStatus: AppointmentStatusEnum | null;
  toStatus: AppointmentStatusEnum;
  changedBy: string;
  reason: string | null;
}

// Every status change goes through this service, so the transition rules and the
// status history live in one place.
@Injectable()
export class AppointmentTransitionService {
  private readonly logger = new Logger(AppointmentTransitionService.name);

  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
    private readonly i18n: I18nService,
  ) {}

  // Caller contract: this checks the role matrix and the ownership of a CUSTOMER only.
  // It does not limit a CLINIC_ADMIN to their own clinics, so every endpoint must first
  // load the appointment in the actor's scope (404 when it is outside it), then call this.
  // It opens its own transaction, so do not call it inside another one.
  async transition(
    appointmentId: string,
    toStatus: AppointmentStatusEnum,
    actor: TransitionActor,
    reason?: string | null,
  ): Promise<AppointmentEntity> {
    const note = reason?.trim() || null;
    if (toStatus === AppointmentStatusEnum.REJECTED && !note) {
      throw new BadRequestException(
        this.i18n.t('errors.appointments.rejection_reason_required'),
      );
    }

    let event!: AppointmentTransitionEvent;
    const updated = await this.appointments.manager.transaction(
      async (manager) => {
        const appointment = await manager.findOne(AppointmentEntity, {
          where: { id: appointmentId },
        });
        if (!appointment) throw this.notFound();
        const fromStatus = appointment.status;
        this.assertAllowed(appointment, toStatus, actor);

        const changes: Partial<AppointmentEntity> = { status: toStatus };
        if (
          toStatus === AppointmentStatusEnum.CONFIRMED ||
          toStatus === AppointmentStatusEnum.REJECTED
        ) {
          changes.reviewed_by = actor.sub;
          changes.reviewed_at = new Date();
        }
        if (toStatus === AppointmentStatusEnum.REJECTED) {
          changes.rejection_reason = note;
        }
        if (toStatus === AppointmentStatusEnum.CANCELLED) {
          changes.cancellation_reason = note;
        }

        // The status guard makes concurrent changes safe: if another request moved the
        // appointment after it was read, nothing is updated and this one is refused.
        const result = await manager
          .createQueryBuilder()
          .update(AppointmentEntity)
          .set(changes)
          .where('id = :id', { id: appointmentId })
          .andWhere('status = :from', { from: fromStatus })
          .execute();
        if (result.affected !== 1) throw this.invalidTransition();

        event = {
          appointmentId,
          fromStatus,
          toStatus,
          changedBy: actor.sub,
          reason: note,
        };
        await this.insertHistory(manager, event);

        return manager.findOneOrFail(AppointmentEntity, {
          where: { id: appointmentId },
        });
      },
    );

    await this.runAfterCommit(event);
    return updated;
  }

  // Appointment creation calls this inside its own transaction to record null -> PENDING.
  // The caller runs afterCommit once that transaction has committed.
  async recordInitialStatus(
    manager: EntityManager,
    appointmentId: string,
    changedBy: string,
  ): Promise<AppointmentTransitionEvent> {
    const event: AppointmentTransitionEvent = {
      appointmentId,
      fromStatus: null,
      toStatus: AppointmentStatusEnum.PENDING,
      changedBy,
      reason: null,
    };
    await this.insertHistory(manager, event);
    return event;
  }

  // Notification hook, called only after the status change has committed.
  // A no-op for now; automated appointment notifications will hook in here.
  afterCommit(event: AppointmentTransitionEvent): Promise<void> {
    this.logger.debug(
      `Appointment ${event.appointmentId}: ${event.fromStatus ?? 'null'} -> ${event.toStatus}`,
    );
    return Promise.resolve();
  }

  async runAfterCommit(event: AppointmentTransitionEvent): Promise<void> {
    // The change is already committed, so a failing hook must not fail the request.
    try {
      await this.afterCommit(event);
    } catch (error) {
      this.logger.error(
        `afterCommit failed for appointment ${event.appointmentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private assertAllowed(
    appointment: AppointmentEntity,
    toStatus: AppointmentStatusEnum,
    actor: TransitionActor,
  ): void {
    const isOwner = appointment.requested_by === actor.sub;
    // Any CLINIC_ADMIN counts as staff here; the clinic scope is checked by the caller.
    // TODO: check the clinic scope here once clinic admins are linked to their clinics.
    const isStaff = actor.roles.some(
      (role) => role === RoleEnum.ADMIN || role === RoleEnum.CLINIC_ADMIN,
    );
    // A customer sees only their own appointments. Anyone else's is reported as
    // missing, so the response does not reveal that it exists.
    if (!isStaff && !isOwner) throw this.notFound();

    // The CUSTOMER role grants a transition only to the customer who booked it.
    const permitted = allowedRolesFor(appointment.status, toStatus).some(
      (role) =>
        actor.roles.includes(role) && (role !== RoleEnum.CUSTOMER || isOwner),
    );
    if (!permitted) throw this.invalidTransition();
  }

  private insertHistory(
    manager: EntityManager,
    event: AppointmentTransitionEvent,
  ) {
    return manager.insert(AppointmentStatusHistoryEntity, {
      appointment_id: event.appointmentId,
      changed_by: event.changedBy,
      old_status: event.fromStatus,
      new_status: event.toStatus,
      reason: event.reason,
    });
  }

  private invalidTransition() {
    return new ConflictException({
      message: this.i18n.t('errors.appointments.invalid_transition'),
      error: APPOINTMENT_INVALID_TRANSITION,
    });
  }

  private notFound() {
    return new NotFoundException(this.i18n.t('errors.appointments.not_found'));
  }
}
