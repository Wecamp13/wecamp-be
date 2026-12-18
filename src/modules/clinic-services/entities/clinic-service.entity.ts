import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';

// Columns follow the clinic_services ERD. Appointment booking needs this table to
// validate the chosen service and snapshot its name, price and duration.
@Entity('clinic_services')
@Index('IDX_clinic_services_clinic_id_is_active', ['clinic_id', 'is_active'])
@Check('CHK_clinic_services_price', '"price" >= 0')
@Check('CHK_clinic_services_duration_minutes', '"duration_minutes" > 0')
export class ClinicServiceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  clinic_id!: string;

  @ManyToOne(() => ClinicEntity, { nullable: false })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Relation<ClinicEntity>;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  // Same precision as appointments.service_price_snapshot, so the snapshot never
  // rounds the price or overflows on insert.
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price!: string;

  @Column({ type: 'int' })
  duration_minutes!: number;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
