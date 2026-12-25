import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { APPOINTMENT_SEED_IDS } from './appointment.seed.js';
import { MedicalRecordEntity } from '../../modules/medical-records/entities/medical-record.entity.js';
import { DiagnosisEntity } from '../../modules/diagnoses/entities/diagnosis.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';

const RECORD_ID = '7c125d08-1861-476a-a712-0df2bf4d3150';

const DIAGNOSES = [
  {
    id: '90749084-93cd-413d-9e1b-08066025d834',
    name: 'Dental plaque',
    description: 'Mild dental plaque buildup.',
    severity: 'MILD',
  },
  {
    id: '90749084-93cd-413d-9e1b-08066025d835',
    name: 'Dermatitis',
    description: 'Mild skin inflammation.',
    severity: 'MILD',
  },
];

export default class MedicalRecordSeeder implements Seeder {
  async run(source: DataSource) {
    const partnerEmail = process.env.SEED_PARTNER_EMAIL;
    if (!partnerEmail) throw new Error('SEED_PARTNER_EMAIL must be defined');
    const examiner = await source.getRepository(UserEntity).findOne({
      where: { email: partnerEmail, roles: { name: RoleEnum.CLINIC_ADMIN } },
    });
    if (!examiner) throw new Error('Clinic admin user not found');

    const appointment_id = APPOINTMENT_SEED_IDS.COMPLETED;

    let recordsCreated = 0;
    let diagnosesCreated = 0;
    await source.transaction(async (manager) => {
      const exists = await manager.existsBy(MedicalRecordEntity, {
        id: RECORD_ID,
      });
      if (!exists) {
        await manager.insert(MedicalRecordEntity, {
          id: RECORD_ID,
          appointment_id,
          examined_by: examiner.id,
          examination_notes: 'Routine check-up. Mild dental plaque.',
          treatment_notes: 'Dental cleaning recommended.',
          examined_at: new Date(),
        });
        recordsCreated++;
      }
      for (const d of DIAGNOSES) {
        const dExists = await manager.existsBy(DiagnosisEntity, { id: d.id });
        if (!dExists) {
          await manager.insert(DiagnosisEntity, {
            id: d.id,
            medical_record_id: RECORD_ID,
            name: d.name,
            description: d.description,
            severity: d.severity,
          });
          diagnosesCreated++;
        }
      }
    });
    console.log(
      `[Seeder] Medical records and diagnoses seeded successfully (${recordsCreated} records, ${diagnosesCreated} diagnoses)`,
    );
  }
}
