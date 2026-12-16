import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';

@Entity('clinic_admins')
export class ClinicAdminEntity {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  user_id!: string;

  @PrimaryColumn({ name: 'clinic_id', type: 'uuid' })
  clinic_id!: string;

  @Column({ name: 'joined_at', type: 'timestamptz', nullable: true })
  joined_at!: Date | null;

  @ManyToOne(() => UserEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;

  @ManyToOne(() => ClinicEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Relation<ClinicEntity>;
}
