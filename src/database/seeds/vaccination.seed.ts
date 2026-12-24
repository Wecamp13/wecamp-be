import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { VaccinationRecordEntity } from '../../modules/vaccinations/entities/vaccination-record.entity.js';
import { VaccinationSource } from '../../modules/vaccinations/enums/vaccination-source.enum.js';
import { CLINIC_SEED_IDS } from './clinic.seed.js';
import { PET_SEED_IDS } from './pet.seed.js';

export default class VaccinationSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const users = dataSource.getRepository(UserEntity);
    async function creator(key: string, role: RoleEnum) {
      const email = process.env[key];
      if (!email) throw new Error(`${key} must be defined`);
      const user = await users.findOne({
        select: { id: true },
        where: { email, roles: { name: role } },
      });
      if (!user) {
        throw new Error(
          `Run UserSeeder with a ${role} account before VaccinationSeeder`,
        );
      }
      return user.id;
    }

    const customer = await creator('SEED_CUSTOMER_EMAIL', RoleEnum.CUSTOMER);
    const partner = await creator('SEED_PARTNER_EMAIL', RoleEnum.CLINIC_ADMIN);
    const admin = await creator('SEED_ADMIN_EMAIL', RoleEnum.ADMIN);

    await dataSource
      .getRepository(VaccinationRecordEntity)
      .createQueryBuilder()
      .insert()
      .values([
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000001',
          pet_id: PET_SEED_IDS.MILO,
          source: VaccinationSource.SELF_REPORTED,
          created_by_user_id: customer,
          administering_clinic_name: 'Happy Pet',
          vaccine_name: 'Rabies',
          administered_at: '2025-03-12',
          notes: 'Imported from a paper vaccination card.',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000002',
          pet_id: PET_SEED_IDS.LUNA,
          source: VaccinationSource.SELF_REPORTED,
          created_by_user_id: customer,
          vaccine_name: 'FVRCP',
          administered_at: '2025-08-20',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000003',
          pet_id: PET_SEED_IDS.MILO,
          source: VaccinationSource.CLINIC_RECORDED,
          created_by_user_id: partner,
          recorded_by_clinic_id: CLINIC_SEED_IDS.SUNRISE,
          administering_clinic_name: 'Sunrise Pet Clinic',
          vaccine_name: 'Rabies',
          administered_at: '2026-03-12',
          next_due_at: '2027-03-12',
          batch_number: 'DEMO-RAB-001',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000004',
          pet_id: PET_SEED_IDS.LUNA,
          source: VaccinationSource.CLINIC_RECORDED,
          created_by_user_id: partner,
          recorded_by_clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
          administering_clinic_name: 'Riverside Animal Care',
          vaccine_name: 'FVRCP',
          administered_at: '2026-08-20',
          next_due_at: '2027-08-20',
          batch_number: 'DEMO-FVRCP-002',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000005',
          pet_id: PET_SEED_IDS.MILO,
          source: VaccinationSource.ADMIN_RECORDED,
          created_by_user_id: admin,
          administering_clinic_name: 'Happy Pet',
          vaccine_name: 'DHPP',
          administered_at: '2026-05-18',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000006',
          pet_id: PET_SEED_IDS.LUNA,
          source: VaccinationSource.CLINIC_RECORDED,
          created_by_user_id: partner,
          recorded_by_clinic_id: CLINIC_SEED_IDS.SUNRISE,
          administering_clinic_name: 'Sunrise Pet Clinic',
          vaccine_name: 'Deleted demo record',
          administered_at: '2026-02-01',
          deleted_at: new Date('2026-02-02T00:00:00Z'),
        },
      ])
      .orIgnore()
      .execute();
  }
}
