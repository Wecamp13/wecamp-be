import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { ClinicServiceEntity } from '../../clinic-services/entities/clinic-service.entity.js';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';
import { PetEntity } from '../../pets/entities/pet.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import {
  ACTIVE_APPOINTMENT_STATUSES,
  AppointmentStatusEnum,
} from '../enums/appointment-status.enum.js';
import { AppointmentStatusHistoryEntity } from './appointment-status-history.entity.js';

const ACTIVE_STATUS_SQL = ACTIVE_APPOINTMENT_STATUSES.map((s) => `'${s}'`).join(
  ', ',
);

// Not extending BaseEntity: the ERD has no deleted_at and appointments are never deleted.
@Entity('appointments')
@Index('IDX_appointments_clinic_id_status', ['clinic_id', 'status'])
@Index('IDX_appointments_requested_by', ['requested_by'])
@Index('IDX_appointments_appointment_date', ['appointment_date'])
@Index(
  'UQ_appointments_active_pet_clinic_date',
  ['pet_id', 'clinic_id', 'appointment_date'],
  { unique: true, where: `"status" IN (${ACTIVE_STATUS_SQL})` },
)
export class AppointmentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  pet_id!: string;

  @ManyToOne(() => PetEntity, { nullable: false })
  @JoinColumn({ name: 'pet_id' })
  pet!: Relation<PetEntity>;

  @Column({ type: 'uuid' })
  clinic_id!: string;

  @ManyToOne(() => ClinicEntity, { nullable: false })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Relation<ClinicEntity>;

  // Nullable per the ERD: the snapshot columns keep the booked service details.
  @Column({ type: 'uuid', nullable: true })
  clinic_service_id!: string | null;

  @ManyToOne(() => ClinicServiceEntity, { nullable: true })
  @JoinColumn({ name: 'clinic_service_id' })
  clinic_service!: Relation<ClinicServiceEntity> | null;

  @Column({ type: 'uuid' })
  requested_by!: string;

  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'requested_by' })
  requester!: Relation<UserEntity>;

  @Column({ type: 'date' })
  appointment_date!: string;

  @Column({ type: 'varchar', nullable: true })
  service_name_snapshot!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  service_price_snapshot!: string | null;

  @Column({ type: 'int', nullable: true })
  service_duration_snapshot!: number | null;

  @Column({ type: 'text', nullable: true })
  symptoms!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: AppointmentStatusEnum.PENDING,
  })
  status!: AppointmentStatusEnum;

  @Column({ type: 'uuid', nullable: true })
  reviewed_by!: string | null;

  @ManyToOne(() => UserEntity, { nullable: true })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer!: Relation<UserEntity> | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewed_at!: Date | null;

  @Column({ type: 'text', nullable: true })
  rejection_reason!: string | null;

  @Column({ type: 'text', nullable: true })
  cancellation_reason!: string | null;

  @OneToMany(
    () => AppointmentStatusHistoryEntity,
    (history) => history.appointment,
  )
  status_histories!: Relation<AppointmentStatusHistoryEntity[]>;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
