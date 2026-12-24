import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';
import { NotificationTypeEnum } from '../enums/notification-type.enum.js';

// Appointment types carry every field (reason only when one was given),
// CLINIC_ANNOUNCEMENT only the clinic, and SYSTEM_ANNOUNCEMENT stores null.
export type NotificationData = {
  appointment_id?: string;
  clinic_id?: string;
  clinic_name?: string;
  pet_name?: string;
  service_name?: string | null;
  appointment_date?: string;
  reason?: string;
};

// Not extending BaseEntity: the ERD has no updated_at or deleted_at.
@Entity('notifications')
@Index('IDX_notifications_user_id_created_at', ['user_id', 'created_at'])
@Index('IDX_notifications_user_id_unread', ['user_id'], {
  where: '"is_read" = false',
})
export class NotificationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // The recipient, not the user who triggered the notification.
  @Column({ type: 'uuid' })
  user_id!: string;

  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;

  @Column({ type: 'varchar', length: 50 })
  type!: NotificationTypeEnum;

  // English fallback: clients translate automatic notifications from type and data.
  @Column({ type: 'varchar' })
  title!: string;

  @Column({ type: 'text' })
  message!: string;

  @Column({ type: 'jsonb', nullable: true })
  data!: NotificationData | null;

  @Column({ type: 'boolean', default: false })
  is_read!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  read_at!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
