import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { RoleEntity } from '../../roles/entities/role.entity.js';
import type { Relation } from 'typeorm';

@Entity('users')
export class UserEntity extends BaseEntity {
  @Column({ type: 'varchar' })
  email!: string;

  @Column({ type: 'varchar', select: false })
  password_hash!: string;

  @Column({ type: 'varchar' })
  full_name!: string;

  @Column({ type: 'varchar' })
  phone!: string;

  @Column({ type: 'text', nullable: true })
  avatar_url?: string;

  @Column({ type: 'boolean', default: false })
  is_email_verified!: boolean;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @ManyToOne('RoleEntity', 'users', { nullable: false })
  @JoinColumn({ name: 'role_id' })
  role!: Relation<RoleEntity>;
}
