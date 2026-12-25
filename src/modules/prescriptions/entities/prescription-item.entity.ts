import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { PrescriptionEntity } from './prescription.entity.js';

// Not extending BaseEntity: ERD v1.1 has no created_at, updated_at or deleted_at.
@Entity('prescription_items')
@Index('IDX_prescription_items_prescription_id', ['prescription_id'])
@Check('CHK_prescription_items_duration_days_positive', '"duration_days" > 0')
export class PrescriptionItemEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: false })
  prescription_id!: string;

  // ON DELETE CASCADE is a DB safety net when a prescription is removed.
  @ManyToOne(() => PrescriptionEntity, (prescription) => prescription.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'prescription_id' })
  prescription!: Relation<PrescriptionEntity>;

  @Column({ type: 'varchar' })
  medication_name!: string;

  @Column({ type: 'varchar' })
  dosage!: string;

  @Column({ type: 'varchar' })
  frequency!: string;

  @Column({ type: 'integer' })
  duration_days!: number;

  @Column({ type: 'text', nullable: true })
  instructions!: string | null;
}
