import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { ClinicAdminEntity } from '../../modules/clinics/entities/clinic-admin.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { VaccinationRecordEntity } from '../../modules/vaccinations/entities/vaccination-record.entity.js';
import { VaccinationSource } from '../../modules/vaccinations/enums/vaccination-source.enum.js';
import { CLINIC_SEED_IDS } from './clinic.seed.js';
import { PET_SEED_IDS } from './pet.seed.js';

import {
  findPetsByOwner,
  findCustomerUsers,
  findClinicAdminUsers,
  findClinics,
  isDemoEnabled,
  deterministicUuid,
  createRng,
  randomInt,
  pickRandom,
} from './_seed-helpers.js';

const DOG_VACCINES = ['Rabies', 'DHPP', 'Leptospirosis', 'Bordetella'];
const CAT_VACCINES = ['Rabies', 'FVRCP', 'Feline Leukemia'];
const ANNUAL_VACCINES = new Set(['Rabies', 'DHPP', 'FVRCP']);

const VACCINE_NOTES: Record<string, string> = {
  Rabies:
    'Annual rabies booster administered after a normal health check. No immediate adverse reaction was observed; owner was advised to monitor for mild soreness at the injection site.',
  DHPP:
    'Core canine combination vaccine given to maintain protection against distemper, hepatitis, parvovirus, and parainfluenza. The pet was bright and afebrile before vaccination.',
  FVRCP:
    'Core feline combination vaccine given to maintain protection against feline viral rhinotracheitis, calicivirus, and panleukopenia. The pet tolerated the injection well.',
  Leptospirosis:
    'Lifestyle vaccine given because the pet regularly walks near outdoor water sources. Owner was reminded to keep the pet well hydrated and to watch for mild lethargy for one day.',
  Bordetella:
    'Kennel cough vaccine administered before a planned boarding stay. A brief examination confirmed the pet was healthy and suitable for vaccination.',
  'Feline Leukemia':
    'Feline leukemia vaccine given after a routine health check. Owner was advised to continue parasite prevention and schedule the next booster as directed.',
};

const SELF_REPORTED_NOTES = [
  'Uploaded from the owner’s paper vaccination booklet during profile setup.',
  'Owner reported this vaccination from a previous clinic visit. Clinic records were not available for verification.',
  'Entered by the owner so the vaccination history stays complete.',
];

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
          notes: 'Owner-reported kitten vaccination from a previous clinic.',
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
          notes: 'Annual rabies booster given during a wellness visit.',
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
          notes: 'Core feline booster given after a normal physical examination.',
        },
        {
          id: '4cedb245-9e64-4b4f-82e9-000000000005',
          pet_id: PET_SEED_IDS.MILO,
          source: VaccinationSource.ADMIN_RECORDED,
          created_by_user_id: admin,
          administering_clinic_name: 'Happy Pet',
          vaccine_name: 'DHPP',
          administered_at: '2026-05-18',
          notes: 'Clinic records were confirmed by the administrator after migration.',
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

    if (!isDemoEnabled()) {
      console.log('[Seeder] Demo data disabled: only core vaccinations ensured');
      return;
    }

    // Bulk vaccinations for bulk customers’ pets, respecting the active unique
    // index on (pet_id, vaccine_name, administered_at).
    const clinicAdmins = await findClinicAdminUsers(dataSource);
    clinicAdmins.sort((a, b) => a.email.localeCompare(b.email));
    const clinics = await findClinics(dataSource);
    clinics.sort((a, b) => a.id.localeCompare(b.id));
    const assignments = await dataSource
      .getRepository(ClinicAdminEntity)
      .find();
    const adminsByClinic = new Map<string, string[]>();
    for (const assignment of assignments) {
      const list = adminsByClinic.get(assignment.clinic_id) ?? [];
      list.push(assignment.user_id);
      adminsByClinic.set(assignment.clinic_id, list);
    }

    const primaryCustomerEmail = process.env.SEED_CUSTOMER_EMAIL;
    const customerList = await findCustomerUsers(dataSource);
    customerList.sort((a, b) => a.email.localeCompare(b.email));
    const customers = customerList.filter(
      (c) => c.email !== primaryCustomerEmail,
    );

    const vaccinationRepo = dataSource.getRepository(VaccinationRecordEntity);
    const existingActive = await vaccinationRepo.find({
      select: { id: true, pet_id: true, vaccine_name: true, administered_at: true },
    });
    const usedSlots = new Set<string>();
    const existingIds = new Set<string>();
    for (const row of existingActive) {
      usedSlots.add(
        `${row.pet_id}|${row.vaccine_name.toLowerCase()}|${row.administered_at}`,
      );
      existingIds.add(row.id);
    }

    let created = 0;
    await dataSource.transaction(async (manager) => {
      for (const customer of customers) {
        const pets = await findPetsByOwner(dataSource, customer.id);
        pets.sort((a, b) => a.id.localeCompare(b.id));
        for (const pet of pets) {
          const petRng = createRng(`vaccinations-${pet.id}`);
          const count = randomInt(0, 3, petRng);
          const vaccinePool =
            pet.species === 'Cat' ? CAT_VACCINES : DOG_VACCINES;

          for (let i = 0; i < count; i++) {
            const vaccineName = pickRandom(vaccinePool, petRng);
            const year = randomInt(2023, 2026, petRng);
            const month = randomInt(1, 12, petRng);
            const day = randomInt(1, 28, petRng);
            const administeredAt = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isClinicRecorded = petRng() < 0.75;
            const clinic = pickRandom(clinics, petRng);
            const clinicAdminIds = adminsByClinic.get(clinic.id) ?? [];
            const eligibleAdmins = clinicAdmins.filter((adminUser) =>
              clinicAdminIds.includes(adminUser.id),
            );
            const recordingAdmin =
              eligibleAdmins.length > 0
                ? pickRandom(eligibleAdmins, petRng)
                : pickRandom(clinicAdmins, petRng);
            const batchNumber = `DEMO-${vaccineName.slice(0, 3).toUpperCase()}-${randomInt(100, 999, petRng)}`;
            const selfReportedNote = pickRandom(SELF_REPORTED_NOTES, petRng);

            const id = deterministicUuid(`vaccination-${pet.id}-${i}`);
            const slotKey = `${pet.id}|${vaccineName.toLowerCase()}|${administeredAt}`;
            if (usedSlots.has(slotKey) || existingIds.has(id)) {
              continue;
            }
            usedSlots.add(slotKey);

            const nextDueAt = ANNUAL_VACCINES.has(vaccineName)
              ? `${String(year + 1).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              : null;

            await manager.insert(VaccinationRecordEntity, {
              id,
              pet_id: pet.id,
              source: isClinicRecorded
                ? VaccinationSource.CLINIC_RECORDED
                : VaccinationSource.SELF_REPORTED,
              created_by_user_id: isClinicRecorded
                ? recordingAdmin.id
                : customer.id,
              recorded_by_clinic_id: isClinicRecorded ? clinic.id : null,
              administering_clinic_name: isClinicRecorded
                ? clinic.name
                : 'Happy Pet',
              vaccine_name: vaccineName,
              administered_at: administeredAt,
              next_due_at: nextDueAt,
              batch_number: isClinicRecorded ? batchNumber : null,
              notes: isClinicRecorded
                ? (VACCINE_NOTES[vaccineName] ?? VACCINE_NOTES.Rabies)
                : selfReportedNote,
            });
            created++;
          }
        }
      }
    });
    console.log(`[Seeder] Bulk vaccinations created: ${created} records`);
  }
}
