import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { MedicalRecordEntity } from '../../medical-records/entities/medical-record.entity.js';
import { PetEntity } from '../../pets/entities/pet.entity.js';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { VaccinationSource } from '../enums/vaccination-source.enum.js';

@Entity('vaccination_records')
@Index('idx_vaccinations_pet_id', ['pet_id'])
@Index('idx_vaccinations_recorded_by_clinic_id', ['recorded_by_clinic_id'])
@Index('idx_vaccinations_administered_at', ['administered_at'])
// The migration manages the partial unique index on the normalized vaccine name.
@Index('uq_vaccination_active_pet_vaccine_date', { synchronize: false })
export class VaccinationRecordEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;

  @Column({ type: 'uuid', nullable: false }) pet_id!: string;
  @ManyToOne(() => PetEntity, { nullable: false })
  @JoinColumn({ name: 'pet_id' })
  pet!: Relation<PetEntity>;

  @Column({ type: 'uuid', nullable: true }) recorded_by_clinic_id!:
    string | null;
  @ManyToOne(() => ClinicEntity, { nullable: true })
  @JoinColumn({ name: 'recorded_by_clinic_id' })
  recorded_by_clinic!: Relation<ClinicEntity> | null;

  @Column({ type: 'uuid', nullable: false }) created_by_user_id!: string;
  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'created_by_user_id' })
  created_by_user!: Relation<UserEntity>;
  @Column({
    type: 'enum',
    enum: VaccinationSource,
    enumName: 'vaccination_source',
  })
  source!: VaccinationSource;

  @ManyToOne(() => MedicalRecordEntity, { nullable: true })
  @JoinColumn({ name: 'medical_record_id', foreignKeyConstraintName: 'fk_vaccination_medical_record' })
  medical_record!: Relation<MedicalRecordEntity> | null;
  @Column({ type: 'uuid', nullable: true }) medical_record_id!: string | null;
  @Column({ type: 'varchar', nullable: true }) administering_clinic_name!:
    string | null;
  @Column({ type: 'varchar' }) vaccine_name!: string;
  @Column({ type: 'date' }) administered_at!: string;
  @Column({ type: 'date', nullable: true }) next_due_at!: string | null;
  @Column({ type: 'varchar', nullable: true }) batch_number!: string | null;
  @Column({ type: 'text', nullable: true }) notes!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) created_at!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at!: Date;
  @DeleteDateColumn({ type: 'timestamptz' }) deleted_at!: Date | null;
}
