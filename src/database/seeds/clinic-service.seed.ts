import { In } from 'typeorm';
import type { DataSource } from 'typeorm';
import type { Seeder } from 'typeorm-extension';
import { AppointmentEntity } from '../../modules/appointments/entities/appointment.entity.js';
import { ClinicServiceEntity } from '../../modules/clinic-services/entities/clinic-service.entity.js';
import { CLINIC_SEED_IDS } from './_seed-helpers.js';

import {
  upsertClinicService,
  isDemoEnabled,
  deterministicUuid,
  createRng,
  randomInt,
  shuffle,
  BULK_CLINICS,
  SERVICE_DEFINITIONS,
} from './_seed-helpers.js';

export { CLINIC_SEED_IDS };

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
    description:
      'A complete nose-to-tail examination with a clear explanation of findings and next steps. Suitable for new pets, annual wellness visits, or any concern about appetite, behaviour, skin, or mobility. The veterinarian reviews vaccination status, answers owner questions, and outlines a practical care plan.',
    symptoms:
      'Fever, vomiting, diarrhoea, loss of appetite, coughing, lethargy',
    price: '200000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_A_GROOMING,
    clinic_id: CLINIC_SEED_IDS.A,
    name: 'Grooming',
    description:
      'Gentle bathing, brushing, coat trimming, nail clipping, and ear cleaning adapted to your pet’s breed and skin. Calm, low-stress handling keeps nervous and senior animals comfortable throughout the session. Groomers check for lumps, fleas, and skin irritation and share any concerns with the clinic team.',
    symptoms: 'Itchy skin, shedding, matted coat, overgrown nails, strong odor',
    price: '220000.00',
    duration_minutes: 60,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_A_DENTAL_CLEANING,
    clinic_id: CLINIC_SEED_IDS.A,
    name: 'Dental cleaning',
    description:
      'Safe sedation, scaling and polishing of the teeth, and a full oral health check to treat tartar, gum inflammation, and bad breath. Digital dental assessment helps identify cracked or loose teeth before they cause pain. Includes home-care advice for daily brushing and dental diets.',
    symptoms: null,
    price: '450000.00',
    duration_minutes: 45,
    is_active: false,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_B_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.B,
    name: 'Vaccination',
    description:
      'Core and lifestyle vaccines for dogs and cats after a brief health check. Each visit records the vaccine, batch details, and next due date to keep protection on schedule. Our team discusses rabies, combination vaccines, and travel or boarding requirements with every owner.',
    symptoms: null,
    price: '350000.00',
    duration_minutes: 20,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.CLINIC_B_WELLNESS_CHECK,
    clinic_id: CLINIC_SEED_IDS.B,
    name: 'Wellness check',
    description:
      'A preventive health review covering weight, dental condition, skin, ears, heart, lungs, and mobility. Ideal for annual check-ups and for tracking changes in senior pets over time. The veterinarian compares findings with previous visits and recommends screening tests or lifestyle adjustments when needed.',
    symptoms: 'Tiredness, weight change, routine health screening, ageing pets',
    price: '250000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.SUNRISE_CHECKUP,
    clinic_id: CLINIC_SEED_IDS.SUNRISE,
    name: 'General Check-up',
    description:
      'A thorough physical examination covering temperature, heart and lung sounds, dental health, skin, eyes, ears, and mobility. Our veterinarian explains each finding clearly and recommends preventive care or follow-up tests as needed. Owners leave with a practical plan for home care and the next visit.',
    symptoms:
      'Fever, vomiting, diarrhoea, coughing, loss of appetite, lethargy',
    price: '200000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.SUNRISE_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.SUNRISE,
    name: 'Vaccination',
    description:
      'Routine vaccination for dogs and cats, including rabies boosters and core combination vaccines. A quick health check is done before each injection, and the next due date is recorded for you. Our team also discusses lifestyle risks, travel requirements, and any mild reactions to watch for after vaccination.',
    symptoms:
      'Rabies prevention, DHPP, FVRCP, booster schedules, travel requirements',
    price: '350000.00',
    duration_minutes: 20,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_CHECKUP,
    clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
    name: 'General Check-up',
    description:
      'A complete physical examination with clear guidance on preventive care. Suitable for annual wellness visits, new pets, or any early sign of illness such as reduced appetite or low energy. The veterinarian reviews weight, dental health, and vaccination status and outlines a simple follow-up plan.',
    symptoms:
      'Fever, vomiting, diarrhoea, coughing, loss of appetite, lethargy',
    price: '200000.00',
    duration_minutes: 30,
    is_active: true,
  },
  {
    id: CLINIC_SERVICE_SEED_IDS.RIVERSIDE_VACCINATION,
    clinic_id: CLINIC_SEED_IDS.RIVERSIDE,
    name: 'Vaccination',
    description:
      'Core and lifestyle vaccinations administered after a brief examination. We record the vaccine details, batch number, and next due date so your pet’s protection stays up to date. Our team reviews your pet’s age, outdoor habits, and boarding plans to recommend the most appropriate schedule.',
    symptoms:
      'Rabies prevention, DHPP, FVRCP, booster schedules, travel requirements',
    price: '350000.00',
    duration_minutes: 20,
    is_active: true,
  },
] as const;

const STATIC_CLINIC_IDS = new Set<string>([
  CLINIC_SEED_IDS.A,
  CLINIC_SEED_IDS.B,
  CLINIC_SEED_IDS.SUNRISE,
  CLINIC_SEED_IDS.RIVERSIDE,
]);

function buildDemoServicePlan(clinicId: string) {
  const rng = createRng(`services-${clinicId}`);
  const serviceCount = randomInt(0, 8, rng);
  const selected = shuffle([...SERVICE_DEFINITIONS], rng).slice(
    0,
    serviceCount,
  );
  return selected.map((def) => ({
    def,
    isActive: rng() < 0.85,
  }));
}

function isSeedGeneratedUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
}

export default class ClinicServiceSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    const expectedByKey = new Map<string, string>();
    const serviceKey = (clinicId: string, name: string) =>
      `${clinicId}|${name.toLowerCase()}`;

    for (const fixture of clinicServiceFixtures) {
      expectedByKey.set(
        serviceKey(fixture.clinic_id, fixture.name),
        fixture.id,
      );
      await upsertClinicService(dataSource, {
        id: fixture.id,
        clinicId: fixture.clinic_id,
        name: fixture.name,
        description: fixture.description,
        symptoms: fixture.symptoms,
        price: fixture.price,
        durationMinutes: fixture.duration_minutes,
        isActive: fixture.is_active,
      });
    }

    if (!isDemoEnabled()) {
      console.log('[Seeder] Demo data disabled: only core services ensured');
      return;
    }

    const demoTargetIds = [
      CLINIC_SEED_IDS.C,
      ...BULK_CLINICS.map((clinic) =>
        deterministicUuid(`clinic-${clinic.name}`),
      ),
    ];

    for (const clinicId of demoTargetIds) {
      if (STATIC_CLINIC_IDS.has(clinicId)) {
        continue;
      }

      for (const { def, isActive } of buildDemoServicePlan(clinicId)) {
        const id = deterministicUuid(`service-${clinicId}-${def.name}`);
        expectedByKey.set(serviceKey(clinicId, def.name), id);
        await upsertClinicService(dataSource, {
          id,
          clinicId,
          name: def.name,
          description: def.description,
          symptoms: def.symptoms,
          price: def.price,
          durationMinutes: def.durationMinutes,
          isActive,
        });
      }
    }

    await this.reconcileLegacyServices(dataSource, expectedByKey);

    console.log(
      '[Seeder] Clinic services seeded: core fixtures plus demo services (0-8 per clinic)',
    );
  }

  private async reconcileLegacyServices(
    dataSource: DataSource,
    expectedByKey: Map<string, string>,
  ): Promise<void> {
    const expectedIds = new Set(expectedByKey.values());
    const stale = (
      await dataSource
        .getRepository(ClinicServiceEntity)
        .createQueryBuilder('service')
        .withDeleted()
        .getMany()
    ).filter((service) => {
      if (expectedIds.has(service.id) || !isSeedGeneratedUuid(service.id)) {
        return false;
      }
      const definition = SERVICE_DEFINITIONS.find(
        (def) => def.name === service.name,
      );
      if (!definition) return false;
      return (
        Number(service.price) === Number(definition.price) &&
        service.duration_minutes === definition.durationMinutes
      );
    });

    if (stale.length === 0) {
      return;
    }

    const staleById = new Map(stale.map((service) => [service.id, service]));
    const staleIds = [...staleById.keys()];

    await dataSource.transaction(async (manager) => {
      const appointmentRepo = manager.getRepository(AppointmentEntity);
      const referencing = await appointmentRepo.find({
        select: { id: true, clinic_service_id: true },
        where: { clinic_service_id: In(staleIds) },
      });
      for (const appointment of referencing) {
        const oldService = staleById.get(appointment.clinic_service_id!);
        const replacementId = oldService
          ? expectedByKey.get(
              `${oldService.clinic_id}|${oldService.name.toLowerCase()}`,
            )
          : undefined;
        await appointmentRepo.update(
          { id: appointment.id },
          { clinic_service_id: replacementId ?? null },
        );
      }

      await manager
        .getRepository(ClinicServiceEntity)
        .createQueryBuilder()
        .delete()
        .where('id IN (:...ids)', { ids: staleIds })
        .execute();
    });

    console.log(
      `[Seeder] Reconciled ${stale.length} legacy seeded clinic services`,
    );
  }
}
