import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';

export const clinicServiceFixtures = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    clinic_id: '10000000-0000-4000-8000-000000000001',
    name: 'General consultation',
    description: 'Initial examination and consultation',
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    clinic_id: '10000000-0000-4000-8000-000000000001',
    name: 'Grooming',
    description: null,
    price: '35.00',
    duration_minutes: 60,
    is_active: true,
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    clinic_id: '10000000-0000-4000-8000-000000000001',
    name: 'Dental cleaning',
    description: 'Currently unavailable',
    price: '80.00',
    duration_minutes: 45,
    is_active: false,
  },
  {
    id: '20000000-0000-4000-8000-000000000004',
    clinic_id: '10000000-0000-4000-8000-000000000002',
    name: 'Vaccination',
    description: null,
    price: '25.00',
    duration_minutes: 20,
    is_active: true,
  },
  {
    id: '20000000-0000-4000-8000-000000000005',
    clinic_id: '10000000-0000-4000-8000-000000000002',
    name: 'Wellness check',
    description: 'Routine health check',
    price: '40.00',
    duration_minutes: 30,
    is_active: true,
  },
] as const;

export default class ClinicServiceSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    await dataSource
      .getRepository(ClinicServiceEntity)
      .createQueryBuilder()
      .insert()
      .values([...clinicServiceFixtures])
      .orIgnore()
      .execute();
  }
}
