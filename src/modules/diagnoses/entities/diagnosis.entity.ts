import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { MedicalRecordEntity } from '../../medical-records/entities/medical-record.entity.js';

@Entity('diagnoses')
export class DiagnosisEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  medical_record_id!: string;

  @ManyToOne(() => MedicalRecordEntity, { nullable: false })
  @JoinColumn({ name: 'medical_record_id' })
  medicalRecord!: Relation<MedicalRecordEntity>;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  severity!: string | null;
}
