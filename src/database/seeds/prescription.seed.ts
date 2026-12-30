import { In } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { todayInAppTimezone } from '../../common/utils/date.util.js';
import { MedicalRecordEntity } from '../../modules/medical-records/entities/medical-record.entity.js';
import { PrescriptionItemEntity } from '../../modules/prescriptions/entities/prescription-item.entity.js';
import { PrescriptionEntity } from '../../modules/prescriptions/entities/prescription.entity.js';

import {
  isDemoEnabled,
  deterministicUuid,
  pickMedicalScenario,
} from './_seed-helpers.js';

const MEDICAL_RECORD_ID = '7c125d08-1861-476a-a712-0df2bf4d3150';

export const PRESCRIPTION_SEED_ID = 'd3f6a1b8-4c2e-4f7a-9b50-6a7b8c9d0e01';

export const PRESCRIPTION_ITEM_FIXTURES = [
  {
    id: 'e4a7b2c9-5d3f-4a8b-8c61-7b8c9d0e1f01',
    prescription_id: PRESCRIPTION_SEED_ID,
    medication_name: 'Chlorhexidine 0.12% oral gel',
    dosage: '1 ml',
    frequency: 'once daily',
    duration_days: 14,
    instructions: 'Apply along the gum line in the evening, after the meal.',
  },
  {
    id: 'e4a7b2c9-5d3f-4a8b-8c61-7b8c9d0e1f02',
    prescription_id: PRESCRIPTION_SEED_ID,
    medication_name: 'Hydrocortisone 1% cream',
    dosage: 'thin layer',
    frequency: 'twice daily',
    duration_days: 7,
    instructions:
      'Apply to the irritated skin only. Do not use on open wounds.',
  },
  {
    id: 'e4a7b2c9-5d3f-4a8b-8c61-7b8c9d0e1f03',
    prescription_id: PRESCRIPTION_SEED_ID,
    medication_name: 'Omega-3 fish oil',
    dosage: '500mg',
    frequency: 'once daily',
    duration_days: 30,
    instructions: 'Give with food to support skin and coat health.',
  },
] as const;

export default class PrescriptionSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    await dataSource.transaction(async (manager) => {
      const record = await manager.findOne(MedicalRecordEntity, {
        select: { id: true, examined_at: true },
        where: { id: MEDICAL_RECORD_ID },
      });
      if (!record) {
        throw new Error(
          'Run MedicalRecordSeeder first: the seeded medical record is missing',
        );
      }

      const current = await manager.findOne(PrescriptionEntity, {
        select: { id: true },
        where: { medical_record_id: record.id },
      });
      if (current && current.id !== PRESCRIPTION_SEED_ID) {
        console.log(
          '[Seeder] Prescriptions skipped: the seeded medical record already has another prescription',
        );
        return;
      }

      if (!current) {
        await manager.insert(PrescriptionEntity, {
          id: PRESCRIPTION_SEED_ID,
          medical_record_id: record.id,
          instructions:
            'Do not let the pet lick the treated skin. Come back if the redness has not improved after 7 days.',
          issued_at: todayInAppTimezone(record.examined_at),
        });
      }

      const existing = await manager.find(PrescriptionItemEntity, {
        select: { id: true },
        where: { id: In(PRESCRIPTION_ITEM_FIXTURES.map((item) => item.id)) },
      });
      const existingIds = new Set(existing.map((item) => item.id));
      const missing = PRESCRIPTION_ITEM_FIXTURES.filter(
        (item) => !existingIds.has(item.id),
      );
      if (missing.length > 0) {
        await manager.insert(PrescriptionItemEntity, missing);
      }

      console.log(
        `[Seeder] Core prescriptions seeded (${current ? 0 : 1} prescriptions, ${missing.length} items)`,
      );
    });

    if (!isDemoEnabled()) {
      return;
    }

    // Bulk prescriptions for medical records that lack one. The instructions
    // and medications come from the same scenario that produced the medical
    // record, so the clinical story stays consistent.
    const records = await dataSource.getRepository(MedicalRecordEntity).find();
    records.sort((a, b) => a.id.localeCompare(b.id));
    let created = 0;
    let itemsCreated = 0;
    await dataSource.transaction(async (manager) => {
      for (const record of records) {
        const existing = await manager.findOne(PrescriptionEntity, {
          select: { id: true },
          where: { medical_record_id: record.id },
        });
        if (existing) continue;

        const scenario = pickMedicalScenario(record.appointment_id);
        const id = deterministicUuid(`prescription-${record.id}`);
        const issuedAt = todayInAppTimezone(record.examined_at ?? new Date());
        await manager.insert(PrescriptionEntity, {
          id,
          medical_record_id: record.id,
          instructions: scenario.prescription.instructions,
          issued_at: issuedAt,
        });
        created++;

        for (const item of scenario.prescription.items) {
          await manager.insert(PrescriptionItemEntity, {
            id: deterministicUuid(
              `prescription-item-${id}-${item.medicationName}`,
            ),
            prescription_id: id,
            medication_name: item.medicationName,
            dosage: item.dosage,
            frequency: item.frequency,
            duration_days: item.durationDays,
            instructions: item.instructions,
          });
          itemsCreated++;
        }
      }
    });
    console.log(
      `[Seeder] Bulk prescriptions created: ${created} prescriptions, ${itemsCreated} items`,
    );
  }
}
