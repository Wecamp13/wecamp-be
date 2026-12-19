import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { ClinicEntity } from '../../modules/clinics/entities/clinic.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';

export const CLINIC_SEED_IDS = {
  SUNRISE: 'f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10',
  RIVERSIDE: '2d9e5b70-1c84-4a63-b7f2-6e0a9c3d5814',
  A: '10000000-0000-4000-8000-000000000001',
  B: '10000000-0000-4000-8000-000000000002',
  C: '10000000-0000-4000-8000-000000000003',
} as const;

export default class ClinicSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    await dataSource
      .getRepository(ClinicEntity)
      .createQueryBuilder()
      .insert()
      .values([
        {
          id: CLINIC_SEED_IDS.SUNRISE,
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
          id: CLINIC_SEED_IDS.RIVERSIDE,
          name: 'Riverside Animal Care',
        },
        {
          id: CLINIC_SEED_IDS.A,
          name: 'Clinic A',
        },
        {
          id: CLINIC_SEED_IDS.B,
          name: 'Clinic B',
        },
        {
          id: CLINIC_SEED_IDS.C,
          name: 'Clinic C',
        },
      ])
      .orIgnore()
      .execute();

    const partnerEmail = process.env.SEED_PARTNER_EMAIL;
    if (!partnerEmail) {
      throw new Error('SEED_PARTNER_EMAIL must be defined');
    }

    const clinicAdmin = await dataSource.getRepository(UserEntity).findOne({
      select: { id: true },
      where: { email: partnerEmail, roles: { name: RoleEnum.CLINIC_ADMIN } },
    });

    if (!clinicAdmin) {
      throw new Error(
        'Run UserSeeder with a CLINIC_ADMIN account before ClinicSeeder',
      );
    }

    await dataSource
      .getRepository(ClinicAdminEntity)
      .createQueryBuilder()
      .insert()
      .values([
        { user_id: clinicAdmin.id, clinic_id: CLINIC_SEED_IDS.SUNRISE },
        { user_id: clinicAdmin.id, clinic_id: CLINIC_SEED_IDS.RIVERSIDE },
        { user_id: clinicAdmin.id, clinic_id: CLINIC_SEED_IDS.A },
      ])
      .orIgnore()
      .execute();
  }
}
