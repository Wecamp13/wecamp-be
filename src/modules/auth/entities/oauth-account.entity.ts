import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { UserEntity } from '../../users/entities/user.entity.js';

@Entity('oauth_accounts')
@Unique(['provider', 'provider_account_id'])
export class OAuthAccountEntity extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  user_id!: string;

  @Column({ type: 'varchar' })
  provider!: string;

  @Column({ name: 'provider_account_id', type: 'varchar' })
  provider_account_id!: string;

  // String target avoids the UserEntity <-> OAuthAccountEntity import cycle.
  @ManyToOne('UserEntity', 'oauth_accounts', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;
}
