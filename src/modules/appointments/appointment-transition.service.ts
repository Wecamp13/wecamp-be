import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import type { EntityManager, Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { AppointmentNotificationsService } from './appointment-notifications.service.js';
import { allowedRolesFor } from './appointment-transitions.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusHistoryEntity } from './entities/appointment-status-history.entity.js';
import { AppointmentStatusEnum } from './enums/appointment-status.enum.js';

export const APPOINTMENT_INVALID_TRANSITION = 'APPOINTMENT_INVALID_TRANSITION';
export const APPOINTMENT_SELF_APPROVAL = 'APPOINTMENT_SELF_APPROVAL';
export const APPOINTMENT_DATE_PASSED = 'APPOINTMENT_DATE_PASSED';
export const CLINIC_INACTIVE = 'CLINIC_INACTIVE';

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
    private readonly appointmentNotifications: AppointmentNotificationsService,
    private readonly i18n: I18nService,
  ) {}

  // Checks the role matrix, the ownership of a CUSTOMER and the clinic of a CLINIC_ADMIN
  // (assigned to it in clinic_admins). Endpoints still load the appointment in the
  // actor's scope first, so a 404 for an out-of-scope row comes before any 409; this
  // check is the last line for a caller that skips that lookup.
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
        const managesClinic = await this.managesClinic(
          manager,
          appointment,
          actor,
        );
        this.assertAllowed(appointment, toStatus, actor, managesClinic);
        if (toStatus === AppointmentStatusEnum.CONFIRMED) {
          this.assertApprovable(appointment, actor);
        }
        // Cancelling stays possible at a closed clinic: it is the only way left to
        // end an open appointment there.
        if (toStatus !== AppointmentStatusEnum.CANCELLED) {
          await this.assertClinicOperating(manager, appointment.clinic_id);
        }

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
  async afterCommit(event: AppointmentTransitionEvent): Promise<void> {
    this.logger.debug(
      `Appointment ${event.appointmentId}: ${event.fromStatus ?? 'null'} -> ${event.toStatus}`,
    );
    await this.appointmentNotifications.notify(event);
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

  // Refuses work on an existing appointment whose clinic is inactive or soft-deleted
  // (findOne hides a soft-deleted row). The shared lock keeps the clinic from being
  // deactivated or deleted until the caller's transaction commits.
  async assertClinicOperating(
    manager: EntityManager,
    clinicId: string,
  ): Promise<void> {
    const clinic = await manager.findOne(ClinicEntity, {
      select: { id: true, is_active: true },
      where: { id: clinicId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!clinic?.is_active) {
      throw this.unprocessable(
        'errors.appointments.clinic_not_operating',
        CLINIC_INACTIVE,
      );
    }
  }

  // Nobody approves their own booking, whatever their role, and a date that has
  // passed can no longer be confirmed. An appointment for today still can.
  private assertApprovable(
    appointment: AppointmentEntity,
    actor: TransitionActor,
  ): void {
    if (appointment.requested_by === actor.sub) {
      throw this.unprocessable(
        'errors.appointments.self_approval',
        APPOINTMENT_SELF_APPROVAL,
      );
    }
    if (appointment.appointment_date < todayInAppTimezone()) {
      throw this.unprocessable(
        'errors.appointments.date_passed',
        APPOINTMENT_DATE_PASSED,
      );
    }
  }

  // True when the actor holds CLINIC_ADMIN and is assigned to the appointment's clinic.
  private async managesClinic(
    manager: EntityManager,
    appointment: AppointmentEntity,
    actor: TransitionActor,
  ): Promise<boolean> {
    if (!actor.roles.includes(RoleEnum.CLINIC_ADMIN)) return false;
    return manager.exists(ClinicAdminEntity, {
      where: { user_id: actor.sub, clinic_id: appointment.clinic_id },
    });
  }

  private assertAllowed(
    appointment: AppointmentEntity,
    toStatus: AppointmentStatusEnum,
    actor: TransitionActor,
    managesClinic: boolean,
  ): void {
    const isOwner = appointment.requested_by === actor.sub;
    const isAdmin = actor.roles.includes(RoleEnum.ADMIN);
    // Anyone who may not see the appointment gets the same 404 as for a missing
    // one, so the response does not reveal that it exists.
    if (!isAdmin && !managesClinic && !isOwner) throw this.notFound();

    // CUSTOMER grants a transition only to the customer who booked it, and
    // CLINIC_ADMIN only to an admin of the appointment's clinic.
    const permitted = allowedRolesFor(appointment.status, toStatus).some(
      (role) =>
        actor.roles.includes(role) &&
        (role !== RoleEnum.CUSTOMER || isOwner) &&
        (role !== RoleEnum.CLINIC_ADMIN || managesClinic),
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

  private unprocessable(key: string, error: string) {
    return new UnprocessableEntityException({
      message: this.i18n.t(key),
      error,
    });
  }

  private notFound() {
    return new NotFoundException(this.i18n.t('errors.appointments.not_found'));
  }
}
