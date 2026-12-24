import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { AppointmentEntity } from '../../appointments/entities/appointment.entity.js';

@Entity('medical_records')
export class MedicalRecordEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid') appointment_id!: string;
  // SCRUM-235: Each appointment can have at most one medical record.
  @OneToOne(() => AppointmentEntity, { nullable: false })
  @JoinColumn({ name: 'appointment_id' })
  appointment!: Relation<AppointmentEntity>;
  @Column('text') findings!: string;
  @Column('text', { nullable: true }) treatment!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) created_at!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at!: Date;
}
