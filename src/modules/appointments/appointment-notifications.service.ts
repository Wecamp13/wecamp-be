import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { NotificationTypeEnum } from '../notifications/enums/notification-type.enum.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { AppointmentTransitionEvent } from './appointment-transition.service.js';
import { AppointmentEntity } from './entities/appointment.entity.js';
import { AppointmentStatusEnum } from './enums/appointment-status.enum.js';

const TYPE_BY_STATUS: Record<AppointmentStatusEnum, NotificationTypeEnum> = {
  [AppointmentStatusEnum.PENDING]: NotificationTypeEnum.APPOINTMENT_CREATED,
  [AppointmentStatusEnum.CONFIRMED]: NotificationTypeEnum.APPOINTMENT_CONFIRMED,
  [AppointmentStatusEnum.REJECTED]: NotificationTypeEnum.APPOINTMENT_REJECTED,
  [AppointmentStatusEnum.CANCELLED]: NotificationTypeEnum.APPOINTMENT_CANCELLED,
  [AppointmentStatusEnum.COMPLETED]: NotificationTypeEnum.APPOINTMENT_COMPLETED,
};

// English fallback: clients translate automatic notifications from type and data.
const TITLE_BY_STATUS: Record<AppointmentStatusEnum, string> = {
  [AppointmentStatusEnum.PENDING]: 'New appointment request',
  [AppointmentStatusEnum.CONFIRMED]: 'Appointment confirmed',
  [AppointmentStatusEnum.REJECTED]: 'Appointment rejected',
  [AppointmentStatusEnum.CANCELLED]: 'Appointment cancelled',
  [AppointmentStatusEnum.COMPLETED]: 'Appointment completed',
};

// Turns a committed status change into notifications for the people it concerns.
@Injectable()
export class AppointmentNotificationsService {
  constructor(
    @InjectRepository(AppointmentEntity)
    private readonly appointments: Repository<AppointmentEntity>,
    private readonly notifications: NotificationsService,
  ) {}

  async notify(event: AppointmentTransitionEvent): Promise<void> {
    const appointment = await this.appointments.findOneOrFail({
      where: { id: event.appointmentId },
      relations: { clinic: true, pet: true },
      // An appointment can still be cancelled after its clinic or pet was soft-deleted.
      withDeleted: true,
    });

    const customerId = appointment.requested_by;
    switch (event.toStatus) {
      case AppointmentStatusEnum.PENDING:
        await this.send(
          event,
          appointment,
          await this.findClinicAdminIds(appointment.clinic_id),
          (details) => `New appointment request for ${details}.`,
        );
        return;
      case AppointmentStatusEnum.CANCELLED: {
        // Whoever cancelled already knows. A customer who also manages the clinic
        // gets the customer's message only.
        const adminIds = await this.findClinicAdminIds(appointment.clinic_id);
        const byCustomer = event.changedBy === customerId;
        await this.send(
          event,
          appointment,
          byCustomer ? [] : [customerId],
          (details) => `Your appointment for ${details} has been cancelled.`,
        );
        await this.send(
          event,
          appointment,
          adminIds.filter((id) => id !== event.changedBy && id !== customerId),
          (details) =>
            byCustomer
              ? `The customer cancelled the appointment for ${details}.`
              : `The appointment for ${details} has been cancelled.`,
        );
        return;
      }
      default: {
        const outcome = event.toStatus.toLowerCase();
        await this.send(
          event,
          appointment,
          [customerId],
          (details) => `Your appointment for ${details} has been ${outcome}.`,
        );
      }
    }
  }

  private async send(
    { toStatus, reason }: AppointmentTransitionEvent,
    appointment: AppointmentEntity,
    recipientIds: string[],
    describe: (details: string) => string,
  ): Promise<void> {
    const { clinic, pet, appointment_date } = appointment;
    const message = describe(
      `${pet.name} at ${clinic.name} on ${appointment_date}`,
    );
    await this.notifications.createForRecipients(recipientIds, {
      type: TYPE_BY_STATUS[toStatus],
      title: TITLE_BY_STATUS[toStatus],
      message: reason ? `${message} Reason: ${reason}` : message,
      data: {
        appointment_id: appointment.id,
        clinic_id: appointment.clinic_id,
        clinic_name: clinic.name,
        pet_name: pet.name,
        service_name: appointment.service_name_snapshot,
        appointment_date,
        ...(reason ? { reason } : {}),
      },
    });
  }

  // Leaves out soft-deleted accounts, and anyone who lost the CLINIC_ADMIN role but
  // still has a clinic_admins row: they may no longer see the clinic's appointments.
  private async findClinicAdminIds(clinicId: string): Promise<string[]> {
    const rows = await this.appointments.manager
      .createQueryBuilder(ClinicAdminEntity, 'clinic_admin')
      .innerJoin('clinic_admin.user', 'user')
      .innerJoin('user.roles', 'role', 'role.name = :role', {
        role: RoleEnum.CLINIC_ADMIN,
      })
      .where('clinic_admin.clinic_id = :clinicId', { clinicId })
      .andWhere('user.deleted_at IS NULL')
      .getMany();
    return rows.map((row) => row.user_id);
  }
}
