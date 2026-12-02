import { Column, Entity, ManyToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import type { Relation } from 'typeorm';

@Entity('roles')
export class RoleEntity extends BaseEntity {
  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'text' })
  description!: string;

  @ManyToMany(() => UserEntity, (user) => user.roles)
  users!: Relation<UserEntity[]>;
}
