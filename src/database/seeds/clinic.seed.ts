import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';

import {
  CLINIC_SEED_IDS,
  BULK_CLINICS,
  upsertClinic,
  ensureClinicAdminAssignment,
  findClinicAdminUsers,
  findClinics,
  findCity,
  isDemoEnabled,
  deterministicUuid,
  clinicImageUrl,
  createRng,
  randomInt,
} from './_seed-helpers.js';

export { CLINIC_SEED_IDS };

export const FIXED_CLINICS = [
  {
    id: CLINIC_SEED_IDS.SUNRISE,
    name: 'Sunrise Pet Clinic',
    description:
      'Sunrise Pet Clinic is a full-service companion animal practice in District 1, Ho Chi Minh City. Our team provides thorough wellness examinations, vaccination programmes, parasite prevention, dental care, diagnostic testing, and soft tissue surgery. The clinic is equipped with an in-house laboratory, digital X-ray, ultrasound, and a calm treatment area for patients who need close monitoring. We believe every pet deserves careful, unhurried attention, so our veterinarians explain findings clearly and build practical care plans with each owner. Whether you are visiting for a puppy check-up or ongoing support for a senior companion, we are committed to safe, compassionate care.',
    phone: '0901234567',
    email: 'hello@sunrisepet.example',
    address: '18 Nguyen Hue, District 1',
    city: 'Ho Chi Minh City',
    latitude: '10.7769',
    longitude: '106.7009',
  },
  {
    id: CLINIC_SEED_IDS.RIVERSIDE,
    name: 'Riverside Animal Care',
    description:
      'Riverside Animal Care is an animal hospital on Vo Van Kiet offering comprehensive medical, surgical, and emergency services for dogs and cats. Our facility includes a monitored emergency room, an operating theatre, digital imaging, and an in-house laboratory for rapid test results. The veterinary team is experienced in managing urgent injuries, respiratory distress, poisoning, and complicated recovery cases. We provide clear estimates and explain each step of treatment so families can make informed decisions. From routine preventive visits to urgent weekend care, Riverside Animal Care is dedicated to stable, attentive treatment and thoughtful follow-up for every patient.',
    phone: '0912345678',
    email: 'contact@riversidecare.example',
    address: '45 Vo Van Kiet, District 1',
    city: 'Ho Chi Minh City',
    latitude: '10.7793',
    longitude: '106.6841',
  },
  {
    id: CLINIC_SEED_IDS.A,
    name: 'Binh Thanh Pet Wellness',
    description:
      'Binh Thanh Pet Wellness is a friendly neighborhood clinic focused on preventive care and everyday health support for dogs and cats. Our services include general check-ups, vaccinations, deworming, nutrition counselling, grooming, and dental assessments. The clinic has a bright examination room, a small diagnostic laboratory, and a comfortable space for short recovery stays. Our veterinarians take time to listen, examine each pet gently, and explain treatment options in simple language. We help owners set up practical routines for weight control, parasite prevention, and dental health so their companions stay well at every stage of life.',
    phone: '0923456789',
    email: 'reception@binhthanhpetwellness.example',
    address: '123 Le Thanh Ton, District 1',
    city: 'Ho Chi Minh City',
    latitude: '10.7872',
    longitude: '106.6995',
  },
  {
    id: CLINIC_SEED_IDS.B,
    name: 'Family Paws Veterinary Clinic',
    description:
      'Family Paws Veterinary Clinic is a family-oriented practice in District 5 dedicated to preventive healthcare for pets of all ages. Our team offers wellness examinations, puppy and kitten vaccination courses, parasite control, blood testing, and nutrition guidance. The clinic combines modern diagnostic equipment with a warm, welcoming atmosphere designed to keep animals relaxed. Our veterinarians work closely with owners to spot early signs of illness and create care plans that fit busy households. We also provide clear written instructions and follow-up reminders, so families can feel confident managing their pet’s health between visits.',
    phone: '0934567890',
    email: 'hello@familypawsvet.example',
    address: '456 Nguyen Chi Thanh, District 5',
    city: 'Ho Chi Minh City',
    latitude: '10.7836',
    longitude: '106.6628',
  },
  {
    id: CLINIC_SEED_IDS.C,
    name: 'Saigon Small Animal Care',
    description:
      'Saigon Small Animal Care is a compact clinic in District 1 offering attentive care for dogs and cats. Our services cover wellness examinations, vaccinations, microchipping, dental cleaning, grooming, and minor surgical procedures. With a clean examination room, an in-house laboratory, and a quiet recovery corner, we can handle many routine and urgent needs on site. Our veterinary team is gentle with nervous pets and takes time to explain every recommendation. We focus on practical prevention and clear communication, helping owners make comfortable decisions for their pets. Whether your companion needs a quick health check or long-term support, we are here to help.',
    phone: '0945678901',
    email: 'care@saigonsmallanimal.example',
    address: '789 Dien Bien Phu, District 1',
    city: 'Ho Chi Minh City',
    latitude: '10.7800',
    longitude: '106.6900',
  },
] as const;

export default class ClinicSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    for (const [index, clinic] of FIXED_CLINICS.entries()) {
      await upsertClinic(dataSource, {
        id: clinic.id,
        name: clinic.name,
        description: clinic.description,
        phone: clinic.phone,
        email: clinic.email,
        address: clinic.address,
        city: clinic.city,
        latitude: clinic.latitude,
        longitude: clinic.longitude,
        logoUrl: clinicImageUrl(index),
        isActive: true,
      });
    }

    const partnerEmail = process.env.SEED_PARTNER_EMAIL;
    if (!partnerEmail) {
      throw new Error('SEED_PARTNER_EMAIL must be defined');
    }
    const partner = await dataSource.getRepository(UserEntity).findOne({
      select: { id: true },
      where: { email: partnerEmail, roles: { name: RoleEnum.CLINIC_ADMIN } },
    });
    if (!partner) {
      throw new Error(
        'Run UserSeeder with a CLINIC_ADMIN account before ClinicSeeder',
      );
    }

    for (const clinicId of [
      CLINIC_SEED_IDS.SUNRISE,
      CLINIC_SEED_IDS.RIVERSIDE,
      CLINIC_SEED_IDS.A,
    ]) {
      await ensureClinicAdminAssignment(dataSource, partner.id, clinicId);
    }

    if (!isDemoEnabled()) {
      console.log('[Seeder] Demo data disabled: only core clinics ensured');
      return;
    }

    const existing = await findClinics(dataSource);
    const rng = createRng('bulk-clinics');

    const demoClinics: {
      id: string;
      name: string;
      city: string | null;
    }[] = [];
    for (const [index, definition] of BULK_CLINICS.entries()) {
      const id = deterministicUuid(`clinic-${definition.name}`);
      const sameNameClinic = existing.find(
        (clinic) => clinic.name === definition.name && clinic.id !== id,
      );
      if (sameNameClinic) {
        continue;
      }
      const city = findCity(definition.city);
      const slug = definition.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '');
      const clinic = await upsertClinic(dataSource, {
        id,
        name: definition.name,
        description: definition.description,
        phone: `09${randomInt(10, 99, rng)}${randomInt(100000, 999999, rng)}`,
        email: `info@${slug}.example`,
        address: definition.address,
        city: city.name,
        latitude: city.latitude,
        longitude: city.longitude,
        logoUrl: clinicImageUrl(FIXED_CLINICS.length + index),
        isActive: true,
      });
      demoClinics.push({
        id: clinic.id,
        name: clinic.name,
        city: clinic.city,
      });
    }

    const clinicAdmins = await findClinicAdminUsers(dataSource);
    clinicAdmins.sort((a, b) => a.email.localeCompare(b.email));
    const allClinics = await findClinics(dataSource);
    allClinics.sort((a, b) => a.id.localeCompare(b.id));
    if (clinicAdmins.length > 0) {
      for (const [index, clinic] of allClinics.entries()) {
        const admin = clinicAdmins[index % clinicAdmins.length];
        await ensureClinicAdminAssignment(dataSource, admin.id, clinic.id);
      }
    }

    console.log(
      `[Seeder] Clinics seeded: ${FIXED_CLINICS.length} core clinics plus ${demoClinics.length} demo clinics`,
    );
  }
}
