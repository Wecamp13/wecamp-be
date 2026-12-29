import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { CLINIC_SEED_IDS } from './clinic.seed.js';

export const CLINIC_SERVICE_SEED_IDS = {
  CLINIC_A_CONSULTATION: '20000000-0000-4000-8000-000000000001',
  CLINIC_A_GROOMING: '20000000-0000-4000-8000-000000000002',
  CLINIC_A_DENTAL_CLEANING: '20000000-0000-4000-8000-000000000003',
  CLINIC_B_VACCINATION: '20000000-0000-4000-8000-000000000004',
  CLINIC_B_WELLNESS_CHECK: '20000000-0000-4000-8000-000000000005',
  SUNRISE_CHECKUP: '20000000-0000-4000-8000-000000000006',
  SUNRISE_VACCINATION: '20000000-0000-4000-8000-000000000007',
  RIVERSIDE_CHECKUP: '20000000-0000-4000-8000-000000000008',
  RIVERSIDE_VACCINATION: '20000000-0000-4000-8000-000000000009',
} as const;

export const clinicServiceFixtures = [
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_A_CONSULTATION,
    clinic_id: CLINIC_SEED_IDS.A,
    name: 'General consultation',
    description: 'Initial examination and consultation',
    symptoms: 'Sốt, nôn, tiêu chảy, bỏ ăn',
    price: '50.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_A_GROOMING,
    clinic_id: CLINIC_SEED_IDS.A,
    name: 'Grooming',
    description: null,
    symptoms: 'Ngứa da, rụng lông, viêm da',
    price: '35.00',
    duration_minutes: 60,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_A_DENTAL_CLEANING,
    clinic_id: CLINIC_SEED_IDS.A,
    name: 'Dental cleaning',
    description: 'Currently unavailable',
    symptoms: null,
    price: '80.00',
    duration_minutes: 45,
    is_active: false,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_B_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.B,
    name: 'Vaccination',
    description: null,
    symptoms: null,
    price: '25.00',
    duration_minutes: 20,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_B_WELLNESS_CHECK,
    clinic_id: CLINIC_SEED_IDS.B,
    name: 'Wellness check',
    description: 'Routine health check',
    symptoms: 'Mệt mỏi, thay đổi cân nặng, khám sức khỏe định kỳ',
    price: '40.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.SUNRISE_CHECKUP,
    clinic_id: CLINIC_SEED_IDS.SUNRISE,
    name: 'General Check-up',
    description: 'Routine health check and consultation',
    symptoms: 'Sốt, nôn, tiêu chảy, ho, bỏ ăn, mệt mỏi',
    price: '200000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.SUNRISE_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.SUNRISE,
    name: 'Vaccination',
    description: 'Routine vaccination',
    symptoms: 'Phòng bệnh dại, care, parvo, bệnh truyền nhiễm',
    price: '350000.00',
    duration_minutes: 20,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_CHECKUP,
    clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
    name: 'General Check-up',
    description: 'Routine health check and consultation',
    symptoms: 'Sốt, nôn, tiêu chảy, ho, bỏ ăn, mệt mỏi',
    price: '200000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
    name: 'Vaccination',
    description: 'Routine vaccination',
    symptoms: 'Phòng bệnh dại, care, parvo, bệnh truyền nhiễm',
    price: '350000.00',
    duration_minutes: 20,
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
