import {
  Entity,
  Column,
  Index,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { MedicalRecordEntity } from './medical-record.entity.js';

@Entity('diagnoses')
export class DiagnosisEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index('idx_diagnoses_record')
  @Column('uuid')
  medical_record_id!: string;
  // SCRUM-236: Several diagnoses can belong to the same medical record.
  @ManyToOne(() => MedicalRecordEntity, { nullable: false })
  @JoinColumn({ name: 'medical_record_id' })
  record!: Relation<MedicalRecordEntity>;
  @Column('varchar', { length: 200 }) name!: string;
  @Column('text', { nullable: true }) notes!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) created_at!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at!: Date;
}
