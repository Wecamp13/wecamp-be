import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { APPOINTMENT_SEED_IDS } from './appointment.seed.js';
import { MedicalRecordEntity } from '../../modules/medical-records/entities/medical-record.entity.js';
import { DiagnosisEntity } from '../../modules/diagnoses/entities/diagnosis.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { AppointmentStatusEnum } from '../../modules/appointments/enums/appointment-status.enum.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';

import {
  findClinicAdminUsers,
  isDemoEnabled,
  deterministicUuid,
  createRng,
  randomInt,
  pickRandom,
  pickMedicalScenario,
} from './_seed-helpers.js';

const RECORD_ID = '7c125d08-1861-476a-a712-0df2bf4d3150';

const DIAGNOSES = [
  {
    id: '90749084-93cd-413d-9e1b-08066025d834',
    name: 'Dental plaque',
    description:
      'Mild plaque and tartar buildup on the upper molars with healthy gum tissue and no tooth mobility.',
    severity: 'MILD',
  },
  {
    id: '90749084-93cd-413d-9e1b-08066025d835',
    name: 'Mild dermatitis',
    description:
      'Localized skin inflammation with mild redness and itching, likely related to a contact allergen.',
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

    let recordsCreated = 0;
    let diagnosesCreated = 0;
    await source.transaction(async (manager) => {
      const exists = await manager.existsBy(MedicalRecordEntity, {
        id: RECORD_ID,
      });
      if (!exists) {
        await manager.insert(MedicalRecordEntity, {
          id: RECORD_ID,
          appointment_id: APPOINTMENT_SEED_IDS.COMPLETED,
          examined_by: examiner.id,
          examination_notes:
            'Milo presented for a routine wellness examination. The owner reports a good appetite, normal activity, and no vomiting or diarrhoea. Physical examination showed a bright, alert patient with a temperature of 38.4 C, clear lungs, and a regular heart rhythm. Mild dental plaque was visible on the upper molars, and body condition was ideal. No masses or joint pain were found.',
          treatment_notes:
            'Routine wellness care completed. Dental cleaning was recommended and discussed with the owner. Continue monthly parasite prevention and maintain the current diet portions. Return for a dental check in six months or sooner if bad breath or drooling appears.',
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

    if (!isDemoEnabled()) {
      console.log(
        `[Seeder] Medical records seeded (${recordsCreated} records, ${diagnosesCreated} diagnoses)`,
      );
      return;
    }

    // Bulk medical records for bulk completed appointments.
    const clinicAdmins = await findClinicAdminUsers(source);
    clinicAdmins.sort((a, b) => a.email.localeCompare(b.email));
    const assignments = await source.getRepository(ClinicAdminEntity).find();
    const adminsByClinic = new Map<string, string[]>();
    for (const assignment of assignments) {
      const list = adminsByClinic.get(assignment.clinic_id) ?? [];
      list.push(assignment.user_id);
      adminsByClinic.set(assignment.clinic_id, list);
    }
    const rng = createRng('bulk-medical-records');

    const completed = await source.getRepository(AppointmentEntity).find({
      where: { status: AppointmentStatusEnum.COMPLETED },
      relations: { pet: true },
    });
    completed.sort((a, b) => a.id.localeCompare(b.id));

    let bulkCreated = 0;
    let bulkDiagnoses = 0;
    await source.transaction(async (manager) => {
      for (const appointment of completed) {
        if (appointment.id === APPOINTMENT_SEED_IDS.COMPLETED) {
          continue;
        }
        const already = await manager.existsBy(MedicalRecordEntity, {
          appointment_id: appointment.id,
        });
        if (already) continue;

        const clinicAdminIds = adminsByClinic.get(appointment.clinic_id) ?? [];
        const eligibleAdmins = clinicAdmins.filter((admin) =>
          clinicAdminIds.includes(admin.id),
        );
        const admin =
          eligibleAdmins.length > 0
            ? pickRandom(eligibleAdmins, rng)
            : pickRandom(clinicAdmins, rng);

        const scenario = pickMedicalScenario(appointment.id);
        const recordId = deterministicUuid(`medical-record-${appointment.id}`);
        const examDate = new Date(
          `${appointment.appointment_date}T09:30:00.000Z`,
        );
        const recordedAt = Number.isNaN(examDate.getTime())
          ? new Date(Date.now() - randomInt(1, 60, rng) * 24 * 60 * 60 * 1000)
          : examDate;

        await manager.insert(MedicalRecordEntity, {
          id: recordId,
          appointment_id: appointment.id,
          examined_by: admin.id,
          examination_notes: scenario.examinationNotes,
          treatment_notes: scenario.treatmentNotes,
          examined_at: recordedAt,
        });
        bulkCreated++;

        await manager.insert(DiagnosisEntity, {
          id: deterministicUuid(`diagnosis-${appointment.id}`),
          medical_record_id: recordId,
          name: scenario.diagnosis.name,
          description: scenario.diagnosis.description,
          severity: scenario.diagnosis.severity,
        });
        bulkDiagnoses++;
      }
    });
    console.log(
      `[Seeder] Bulk medical records created: ${bulkCreated} records, ${bulkDiagnoses} diagnoses`,
    );
  }
}
