import {
  Column,
  Entity,
  Index,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { MedicalRecordEntity } from '../../medical-records/entities/medical-record.entity.js';
import { PrescriptionItemEntity } from './prescription-item.entity.js';

// Not extending BaseEntity: ERD v1.1 has no created_at, updated_at or deleted_at.
@Entity('prescriptions')
@Index('UQ_prescriptions_medical_record_id', ['medical_record_id'], {
  unique: true,
})
export class PrescriptionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: false })
  medical_record_id!: string;

  // ERD v1.1: a medical record has at most one prescription.
  // ON DELETE RESTRICT keeps the medical record while a prescription exists.
  @OneToOne(() => MedicalRecordEntity, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'medical_record_id',
    foreignKeyConstraintName: 'FK_prescriptions_medical_record_id',
  })
  medical_record!: Relation<MedicalRecordEntity>;

  @Column({ type: 'text', nullable: true })
  instructions!: string | null;

  @Column({ type: 'date' })
  issued_at!: string;

  @OneToMany(() => PrescriptionItemEntity, (item) => item.prescription)
  items!: Relation<PrescriptionItemEntity[]>;
}
