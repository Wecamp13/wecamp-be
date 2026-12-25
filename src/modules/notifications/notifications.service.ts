import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import type {
  NotificationDto,
  NotificationListDto,
} from './dto/notification-response.dto.js';
import type { QueryNotificationDto } from './dto/query-notification.dto.js';
import { NotificationEntity } from './entities/notification.entity.js';

export type NotificationViewer = Pick<AuthenticatedUser, 'sub' | 'roles'>;

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notifications: Repository<NotificationEntity>,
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
    const isAdmin = viewer.roles?.includes(RoleEnum.ADMIN) ?? false;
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
    if (isAdmin) {
      // withDeleted keeps the recipient of a notification whose account was soft-deleted.
      qb.withDeleted()
        .innerJoin('notification.user', 'recipient')
        .addSelect(['recipient.id', 'recipient.full_name', 'recipient.email']);
    }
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
