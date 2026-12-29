import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';

// Appointment snapshots use the same price precision.
@Entity('clinic_services')
@Index('IDX_clinic_services_clinic_id_is_active', ['clinic_id', 'is_active'])
@Check('CHK_clinic_services_price_non_negative', '"price" >= 0')
@Check('CHK_clinic_services_duration_positive', '"duration_minutes" > 0')
export class ClinicServiceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'uuid' })
  clinic_id!: string;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'text', nullable: true })
  symptoms!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price!: string;

  @Column({ type: 'integer' })
  duration_minutes!: number;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  created_at!: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  updated_at!: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
  })
  deleted_at!: Date | null;

  @ManyToOne(() => ClinicEntity, (clinic) => clinic.services, {
    nullable: false,
    onDelete: 'NO ACTION',
  })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Relation<ClinicEntity>;
}
