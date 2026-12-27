import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import {
  type EntityManager,
  In,
  type Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { AppointmentEntity } from '../appointments/entities/appointment.entity.js';
import { ClinicAdminEntity } from '../clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../clinics/entities/clinic.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import type {
  DeleteAllNotificationsDto,
  MarkAllReadDto,
  NotificationDto,
  NotificationListDto,
  SendNotificationResultDto,
} from './dto/notification-response.dto.js';
import type { QueryNotificationDto } from './dto/query-notification.dto.js';
import type {
  BroadcastNotificationDto,
  SendClinicNotificationDto,
  SendNotificationDto,
} from './dto/send-notification.dto.js';
import { NotificationEntity } from './entities/notification.entity.js';
import { NotificationTypeEnum } from './enums/notification-type.enum.js';

export type NotificationViewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;

export type NotificationContent = Pick<
  NotificationEntity,
  'type' | 'title' | 'message' | 'data'
>;

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notifications: Repository<NotificationEntity>,
    private readonly i18n: I18nService,
  ) {}

  /**
   * ADMIN sees every notification with its recipient; any other account sees
   * only its own. The scope and the filters are combined with AND, so user_id
   * can narrow the list but never widen it.
   */
  async findAll(
    viewer: NotificationViewer,
    query: QueryNotificationDto,
  ): Promise<NotificationListDto> {
    const { page, limit, sort_by, sort_order } = query;
    const isAdmin = this.isAdmin(viewer);
    const qb = this.notifications.createQueryBuilder('notification');
    if (!isAdmin) {
      qb.andWhere('notification.user_id = :viewerId', { viewerId: viewer.sub });
    }
    if (query.user_id) {
      qb.andWhere('notification.user_id = :userId', { userId: query.user_id });
    }
    if (query.is_read !== undefined) {
      // The DTO allows only a boolean, so inlining it is safe, and a literal matches
      // the partial unread index even under a generic query plan.
      qb.andWhere(`notification.is_read = ${query.is_read ? 'true' : 'false'}`);
    }
    if (query.type) {
      qb.andWhere('notification.type = :type', { type: query.type });
    }

    // Counted before the join, which no filter uses.
    const countQuery = qb.clone();
    if (isAdmin) this.selectRecipient(qb);
    const [rows, total] = await Promise.all([
      qb
        .orderBy(`notification.${sort_by}`, sort_order)
        .addOrderBy('notification.id', 'DESC')
        // The join is many-to-one, so plain OFFSET/LIMIT pages the rows correctly.
        .offset((page - 1) * limit)
        .limit(limit)
        .getMany(),
      countQuery.getCount(),
    ]);

    return {
      items: rows.map((row) => this.toDto(row, isAdmin)),
      meta: { total, page, limit, total_pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Same scope as findAll. Another user's notification is reported as missing,
   * so its existence is not revealed. Reading it does not mark it as read.
   */
  async findOne(
    viewer: NotificationViewer,
    id: string,
  ): Promise<NotificationDto> {
    const isAdmin = this.isAdmin(viewer);
    const qb = this.notifications
      .createQueryBuilder('notification')
      .where('notification.id = :id', { id });
    if (isAdmin) {
      this.selectRecipient(qb);
    } else {
      qb.andWhere('notification.user_id = :viewerId', { viewerId: viewer.sub });
    }
    return this.toDto(this.assertFound(await qb.getOne()), isAdmin);
  }

  /**
   * Only the recipient may mark a notification as read. ADMIN gets no exception,
   * unlike in findAll, so an admin never clears another user's unread badge.
   */
  async markRead(userId: string, id: string): Promise<NotificationDto> {
    await this.markUnreadAsRead(userId, id);
    const row = await this.notifications
      .createQueryBuilder('notification')
      .where('notification.id = :id', { id })
      .andWhere('notification.user_id = :userId', { userId })
      .getOne();
    return this.toDto(this.assertFound(row), false);
  }

  async markAllRead(userId: string): Promise<MarkAllReadDto> {
    return { updated_count: await this.markUnreadAsRead(userId) };
  }

  /**
   * Sends one SYSTEM_ANNOUNCEMENT to each selected user. If any of them does not
   * exist, is deleted or is inactive, nobody is notified. The records go in as a
   * single INSERT, so they are created all together or not at all.
   */
  async send(dto: SendNotificationDto): Promise<SendNotificationResultDto> {
    const recipientIds = [...new Set(dto.recipient_ids)];
    // Soft-deleted accounts are left out of the count by TypeORM.
    const active = await this.notifications.manager.countBy(UserEntity, {
      id: In(recipientIds),
      is_active: true,
    });
    if (active !== recipientIds.length) {
      throw new UnprocessableEntityException({
        message: this.i18n.t('errors.notifications.invalid_recipient'),
        error: 'INVALID_RECIPIENT',
      });
    }
    return {
      created_count: await this.createForRecipients(recipientIds, {
        type: NotificationTypeEnum.SYSTEM_ANNOUNCEMENT,
        title: dto.title,
        message: dto.message,
        data: null,
      }),
    };
  }

  /**
   * Sends one SYSTEM_ANNOUNCEMENT to every active user, the sender included.
   * Roles are not joined, so a user with several roles gets one record.
   */
  async broadcast(
    dto: BroadcastNotificationDto,
  ): Promise<SendNotificationResultDto> {
    return {
      created_count: await this.createForActiveUsers(
        this.notifications.manager,
        {
          type: NotificationTypeEnum.SYSTEM_ANNOUNCEMENT,
          title: dto.title,
          message: dto.message,
          data: null,
        },
      ),
    };
  }

  /**
   * Sends one CLINIC_ANNOUNCEMENT to the customers of a clinic the sender is
   * assigned to: all of them, or only recipient_ids when it is given. If any of
   * those is not a customer of the clinic, nobody is notified.
   */
  async sendToClinicCustomers(
    senderId: string,
    clinicId: string,
    dto: SendClinicNotificationDto,
  ): Promise<SendNotificationResultDto> {
    const { manager } = this.notifications;
    // A clinic the sender is not assigned to is reported as missing, so its
    // existence is not revealed. TypeORM leaves out soft-deleted clinics.
    const clinic = await manager
      .createQueryBuilder(ClinicEntity, 'clinic')
      .select(['clinic.id', 'clinic.name', 'clinic.is_active'])
      .innerJoin(
        ClinicAdminEntity,
        'assignment',
        'assignment.clinic_id = clinic.id AND assignment.user_id = :senderId',
        { senderId },
      )
      .where('clinic.id = :clinicId', { clinicId })
      .getOne();
    if (!clinic) {
      throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
    }
    if (!clinic.is_active) {
      throw new UnprocessableEntityException({
        message: this.i18n.t('errors.notifications.clinic_inactive'),
        error: 'CLINIC_INACTIVE',
      });
    }

    const recipientIds = dto.recipient_ids && [...new Set(dto.recipient_ids)];
    const created_count = await manager.transaction(async (transaction) => {
      const created = await this.createForActiveUsers(
        transaction,
        {
          type: NotificationTypeEnum.CLINIC_ANNOUNCEMENT,
          title: dto.title,
          message: dto.message,
          data: { clinic_id: clinic.id, clinic_name: clinic.name },
        },
        (qb) => {
          this.limitToClinicCustomers(qb, clinic.id);
          if (recipientIds) {
            qb.andWhere('recipient.id IN (:...recipientIds)', { recipientIds });
          }
        },
      );
      // Thrown inside the transaction, so the records just created are undone.
      if (recipientIds && created !== recipientIds.length) {
        throw new UnprocessableEntityException({
          message: this.i18n.t('errors.notifications.recipient_not_customer'),
          error: 'INVALID_RECIPIENT',
        });
      }
      return created;
    });
    return { created_count };
  }

  /**
   * Deletes the record itself, whoever received it: the table has no deleted_at.
   * The endpoint is open to ADMIN only, so there is no owner condition.
   */
  async remove(id: string): Promise<null> {
    const { affected } = await this.notifications.delete({ id });
    if (!affected) this.throwNotFound();
    return null;
  }

  /** Deletes every notification in the system, not only those of the caller. */
  async removeAll(): Promise<DeleteAllNotificationsDto> {
    const { affected } = await this.notifications.deleteAll();
    return { deleted_count: affected ?? 0 };
  }

  /**
   * Creates one unread notification per recipient and returns how many were
   * created. Other modules call this after their own transaction has committed.
   * When data has an appointment_id, a recipient who already has a notification
   * of the same type for that appointment is skipped, so a repeated event does
   * not notify anyone twice.
   */
  async createForRecipients(
    recipientIds: string[],
    content: NotificationContent,
  ): Promise<number> {
    let userIds = [...new Set(recipientIds)];
    const appointmentId = content.data?.appointment_id;
    if (userIds.length > 0 && appointmentId) {
      const notified = await this.findNotifiedUserIds(
        userIds,
        content.type,
        appointmentId,
      );
      userIds = userIds.filter((id) => !notified.has(id));
    }
    if (userIds.length === 0) return 0;

    await this.notifications.insert(
      userIds.map((user_id) => ({ ...content, user_id })),
    );
    return userIds.length;
  }

  /**
   * Creates one unread notification for each active user that limit keeps (every
   * active user without it) and returns how many were created. The database picks
   * the recipients in the same INSERT that writes the records.
   */
  private async createForActiveUsers(
    manager: EntityManager,
    { type, title, message, data }: NotificationContent,
    limit?: (qb: SelectQueryBuilder<UserEntity>) => void,
  ): Promise<number> {
    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(NotificationEntity, ['user_id', 'type', 'title', 'message', 'data'])
      .valuesFromSelect((qb) => {
        const recipients = qb
          // Soft-deleted accounts are left out by TypeORM.
          .select('recipient.id')
          .addSelect(':type')
          .addSelect(':title')
          .addSelect(':message')
          .addSelect('CAST(:data AS jsonb)')
          .from(UserEntity, 'recipient')
          .where('recipient.is_active = true')
          .setParameters({
            type,
            title,
            message,
            data: data && JSON.stringify(data),
          });
        limit?.(recipients);
        return recipients;
      })
      .updateEntity(false)
      .returning('id')
      .execute();
    return (result.raw as object[]).length;
  }

  /**
   * The one definition of a clinic's customer: a user who requested at least one
   * appointment there, in any status. EXISTS keeps a user with several
   * appointments to one row.
   */
  private limitToClinicCustomers(
    qb: SelectQueryBuilder<UserEntity>,
    clinicId: string,
  ): void {
    const appointments = qb
      .subQuery()
      .select('1')
      .from(AppointmentEntity, 'appointment')
      .where('appointment.requested_by = recipient.id')
      .andWhere('appointment.clinic_id = :clinicId')
      .getQuery();
    qb.andWhere(`EXISTS ${appointments}`, { clinicId });
  }

  private isAdmin(viewer: NotificationViewer): boolean {
    return viewer.roles?.includes(RoleEnum.ADMIN) ?? false;
  }

  private selectRecipient(qb: SelectQueryBuilder<NotificationEntity>): void {
    // withDeleted keeps the recipient of a notification whose account was soft-deleted.
    qb.withDeleted()
      .innerJoin('notification.user', 'recipient')
      .addSelect(['recipient.id', 'recipient.full_name', 'recipient.email']);
  }

  private assertFound(row: NotificationEntity | null): NotificationEntity {
    if (!row) this.throwNotFound();
    return row;
  }

  private throwNotFound(): never {
    throw new NotFoundException(this.i18n.t('errors.notifications.not_found'));
  }

  private async findNotifiedUserIds(
    userIds: string[],
    type: NotificationTypeEnum,
    appointmentId: string,
  ): Promise<Set<string>> {
    const rows = await this.notifications
      .createQueryBuilder('notification')
      .select(['notification.id', 'notification.user_id'])
      .where('notification.user_id IN (:...userIds)', { userIds })
      .andWhere('notification.type = :type', { type })
      .andWhere("notification.data ->> 'appointment_id' = :appointmentId", {
        appointmentId,
      })
      .getMany();
    return new Set(rows.map((row) => row.user_id));
  }

  // Skipping rows that are already read keeps their first read_at.
  private async markUnreadAsRead(userId: string, id?: string): Promise<number> {
    const update = this.notifications
      .createQueryBuilder()
      .update()
      .set({ is_read: true, read_at: () => 'now()' })
      .where('user_id = :userId', { userId })
      .andWhere('is_read = false');
    if (id) update.andWhere('id = :id', { id });
    const { affected } = await update.execute();
    return affected ?? 0;
  }

  private toDto(row: NotificationEntity, isAdmin: boolean): NotificationDto {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      data: row.data,
      is_read: row.is_read,
      read_at: row.read_at,
      created_at: row.created_at,
      ...(isAdmin && {
        recipient: {
          id: row.user.id,
          full_name: row.user.full_name,
          email: row.user.email,
        },
      }),
    };
  }
}
