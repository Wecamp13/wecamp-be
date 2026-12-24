import {
  Column,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { PrescriptionItemEntity } from './prescription-item.entity.js';

// Not extending BaseEntity: ERD v1.1 has no created_at, updated_at or deleted_at.
@Entity('prescriptions')
@Index('UQ_prescriptions_medical_record_id', ['medical_record_id'], {
  unique: true,
})
export class PrescriptionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Store medical_record_id without a foreign key. medical_records does not exist yet.
  // The FK waits for SCRUM-276 after SCRUM-235 medical_records lands.
  @Column({ type: 'uuid', nullable: false })
  medical_record_id!: string;

  @Column({ type: 'text', nullable: true })
  instructions!: string | null;

  @Column({ type: 'date' })
  issued_at!: string;

  @OneToMany(() => PrescriptionItemEntity, (item) => item.prescription)
  items!: Relation<PrescriptionItemEntity[]>;
}
