import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
  OneToMany,
  ManyToOne,
  type Relation,
} from 'typeorm';
import { AppointmentEntity } from '../../appointments/entities/appointment.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { DiagnosisEntity } from '../../diagnoses/entities/diagnosis.entity.js';

@Entity('medical_records')
export class MedicalRecordEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  appointment_id!: string;

  @OneToOne(() => AppointmentEntity, { nullable: false })
  @JoinColumn({ name: 'appointment_id' })
  appointment!: Relation<AppointmentEntity>;

  @Column({ type: 'uuid' })
  examined_by!: string;

  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'examined_by' })
  examiner!: Relation<UserEntity>;

  @Column({ type: 'text', nullable: true })
  examination_notes!: string | null;

  @Column({ type: 'text', nullable: true })
  treatment_notes!: string | null;

  @Column({ type: 'timestamptz' })
  examined_at!: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @OneToMany(() => DiagnosisEntity, (diagnosis) => diagnosis.medicalRecord)
  diagnoses!: Relation<DiagnosisEntity[]>;
}
