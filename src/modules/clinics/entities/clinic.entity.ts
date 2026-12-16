import { Column, Entity, OneToMany } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { ClinicServiceEntity } from '../../clinic-services/entities/clinic-service.entity.js';

@Entity('clinics')
export class ClinicEntity extends BaseEntity {
  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', nullable: true })
  email!: string | null;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'varchar', nullable: true })
  city!: string | null;

  @Column({ type: 'numeric', nullable: true })
  latitude!: string | null;

  @Column({ type: 'numeric', nullable: true })
  longitude!: string | null;

  @Column({ type: 'varchar', nullable: true })
  logo_url!: string | null;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @OneToMany(() => ClinicServiceEntity, (service) => service.clinic)
  services!: Relation<ClinicServiceEntity[]>;
}
