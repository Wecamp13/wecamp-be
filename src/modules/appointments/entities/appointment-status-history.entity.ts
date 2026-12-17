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
import { AppointmentStatusEnum } from '../enums/appointment-status.enum.js';
import { AppointmentEntity } from './appointment.entity.js';

// Append-only: rows are inserted on every status change and never updated.
@Entity('appointment_status_histories')
@Index('IDX_appointment_status_histories_appointment_created', [
  'appointment_id',
  'created_at',
])
export class AppointmentStatusHistoryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  appointment_id!: string;

  @ManyToOne(
    () => AppointmentEntity,
    (appointment) => appointment.status_histories,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'appointment_id' })
  appointment!: Relation<AppointmentEntity>;

  @Column({ type: 'uuid' })
  changed_by!: string;

  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'changed_by' })
  changer!: Relation<UserEntity>;

  // null for the initial "created" entry (null -> PENDING).
  @Column({ type: 'varchar', length: 20, nullable: true })
  old_status!: AppointmentStatusEnum | null;

  @Column({ type: 'varchar', length: 20 })
  new_status!: AppointmentStatusEnum;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
