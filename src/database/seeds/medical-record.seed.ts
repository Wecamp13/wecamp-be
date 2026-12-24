import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { APPOINTMENT_SEED_IDS } from './appointment.seed.js';
import { MedicalRecordEntity } from '../../modules/medical-records/entities/medical-record.entity.js';
import { DiagnosisEntity } from '../../modules/medical-records/entities/diagnosis.entity.js';

export default class MedicalRecordSeeder implements Seeder {
  async run(source: DataSource) {
    const appointment_id = APPOINTMENT_SEED_IDS.COMPLETED;
    const id = '7c125d08-1861-476a-a712-0df2bf4d3150';
    await source.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(MedicalRecordEntity)
        .values({
          id,
          appointment_id,
          findings: 'Routine check-up. Mild dental plaque.',
        })
        .orIgnore()
        .execute();
      if (await manager.existsBy(MedicalRecordEntity, { id, appointment_id })) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(DiagnosisEntity)
          .values({
            id: '90749084-93cd-413d-9e1b-08066025d834',
            medical_record_id: id,
            name: 'Dental plaque',
          })
          .orIgnore()
          .execute();
      }
    });
  }
}
