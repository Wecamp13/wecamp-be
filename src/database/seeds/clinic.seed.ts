import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { ClinicEntity } from '../../modules/clinics/entities/clinic.entity.js';

export default class ClinicSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    await dataSource
      .getRepository(ClinicEntity)
      .createQueryBuilder()
      .insert()
      .values([
        {
          id: 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10',
          name: 'Sunrise Pet Clinic',
          description:
            'Full-service companion animal clinic offering wellness exams, vaccinations, and surgery.',
          phone: '0901234567',
          email: 'hello@sunrisepet.example',
          address: '18 Nguyen Hue, District 1',
          city: 'Ho Chi Minh City',
          latitude: '10.7769',
          longitude: '106.7009',
          logo_url: 'https://placehold.co/256x256/png?text=Sunrise',
        },
        {
          id: '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814',
          name: 'Riverside Animal Care',
        },
        {
          id: '10000000-0000-4000-8000-000000000001',
          name: 'Clinic A',
        },
        {
          id: '10000000-0000-4000-8000-000000000002',
          name: 'Clinic B',
        },
        {
          id: '10000000-0000-4000-8000-000000000003',
          name: 'Clinic C',
        },
      ])
      .orIgnore()
      .execute();
  }
}
