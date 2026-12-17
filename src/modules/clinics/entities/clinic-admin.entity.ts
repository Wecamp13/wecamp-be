import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity.js';
import { ClinicEntity } from './clinic.entity.js';

@Entity('clinic_admins')
export class ClinicAdminEntity {
  @PrimaryColumn({ type: 'uuid' })
  user_id!: string;

  @ManyToOne(() => UserEntity, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;

  @Column({ type: 'uuid' })
  clinic_id!: string;

  @ManyToOne(() => ClinicEntity, { nullable: false })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Relation<ClinicEntity>;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joined_at!: Date;
}
