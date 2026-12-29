import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from '../../clinic-services/entities/clinic-service.entity.js';
import {
  ClinicRecommendationService,
  recommendClinicsFromData,
  type RecommendationClinicRecord,
  type RecommendationServiceRecord,
} from './clinic-recommendation.service.js';

const deletedAt = new Date('2026-01-01T00:00:00.000Z');

const CLINIC_IDS = {
  A: 'clinic-a',
  B: 'clinic-b',
  SUNRISE: 'clinic-sunrise',
  RIVERSIDE: 'clinic-riverside',
  INACTIVE: 'clinic-inactive',
  DELETED: 'clinic-deleted',
} as const;

const clinics: RecommendationClinicRecord[] = [
  {
    id: CLINIC_IDS.A,
    name: 'Clinic A',
    description: null,
    address: '1 Le Loi',
    city: null,
    phone: '0900000001',
    email: 'a@example.test',
    logo_url: null,
    is_active: true,
  },
  {
    id: CLINIC_IDS.B,
    name: 'Clinic B',
    description: null,
    address: null,
    city: null,
    phone: null,
    email: null,
    logo_url: null,
    is_active: true,
  },
  {
    id: CLINIC_IDS.SUNRISE,
    name: 'Sunrise Pet Clinic',
    description: 'Full-service companion animal clinic',
    address: '18 Nguyen Hue, District 1',
    city: 'Ho Chi Minh City',
    phone: '0901234567',
    email: 'hello@sunrisepet.example',
    logo_url: 'https://placehold.co/256x256/png?text=Sunrise',
    is_active: true,
  },
  {
    id: CLINIC_IDS.RIVERSIDE,
    name: 'Riverside Animal Care',
    description: null,
    address: null,
    city: null,
    phone: null,
    email: null,
    logo_url: null,
    is_active: true,
  },
  {
    id: CLINIC_IDS.INACTIVE,
    name: 'Hidden Clinic',
    description: null,
    address: null,
    city: 'Ho Chi Minh City',
    phone: null,
    email: null,
    logo_url: null,
    is_active: false,
  },
  {
    id: CLINIC_IDS.DELETED,
    name: 'Deleted Clinic',
    description: null,
    address: null,
    city: 'Ho Chi Minh City',
    phone: null,
    email: null,
    logo_url: null,
    is_active: true,
    deleted_at: deletedAt,
  },
];

function service(
  id: string,
  clinic_id: string,
  name: string,
  price: string,
  overrides: Partial<RecommendationServiceRecord> = {},
): RecommendationServiceRecord {
  return {
    id,
    clinic_id,
    name,
    description: null,
    symptoms: null,
    price,
    duration_minutes: 30,
    is_active: true,
    ...overrides,
  };
}

const services: RecommendationServiceRecord[] = [
  service('a-general', CLINIC_IDS.A, 'General consultation', '50.00', {
    description: 'Initial examination and consultation',
  }),
  service('a-grooming', CLINIC_IDS.A, 'Grooming', '35.00', {
    duration_minutes: 60,
  }),
  service('a-dental-inactive', CLINIC_IDS.A, 'Dental cleaning', '80.00', {
    description: 'Currently unavailable',
    is_active: false,
  }),
  service('a-deleted', CLINIC_IDS.A, 'Dental cleaning', '70.00', {
    deleted_at: deletedAt,
  }),
  service('b-vaccination', CLINIC_IDS.B, 'Vaccination', '25.00', {
    duration_minutes: 20,
  }),
  service('b-wellness', CLINIC_IDS.B, 'Wellness check', '40.00', {
    description: 'Routine health check',
  }),
  service('sunrise-checkup', CLINIC_IDS.SUNRISE, 'General Check-up', '200000.00', {
    description: 'Routine health check and consultation',
  }),
  service('sunrise-vaccination', CLINIC_IDS.SUNRISE, 'Vaccination', '350000.00', {
    description: 'Routine vaccination',
    duration_minutes: 20,
  }),
  service('riverside-checkup', CLINIC_IDS.RIVERSIDE, 'General Check-up', '200000.00', {
    description: 'Routine health check and consultation',
  }),
  service('riverside-vaccination', CLINIC_IDS.RIVERSIDE, 'Vaccination', '350000.00', {
    description: 'Routine vaccination',
    duration_minutes: 20,
  }),
  service('inactive-checkup', CLINIC_IDS.INACTIVE, 'General Check-up', '100000.00'),
  service('deleted-checkup', CLINIC_IDS.DELETED, 'General Check-up', '100000.00'),
];

describe('recommendClinicsFromData', () => {
  it('matches symptoms directly against service descriptions, with city bonus and truthful reasons', () => {
    const result = recommendClinicsFromData(
      clinics,
      services,
      { symptoms: ['health check'], city: 'TP.HCM' },
    );

    expect(result.matches[0]).toMatchObject({
      clinic: {
        id: CLINIC_IDS.SUNRISE,
        name: 'Sunrise Pet Clinic',
        city: 'Ho Chi Minh City',
      },
      score: 6,
      matched_on: 'symptom',
      matched_terms: ['health check'],
      matched_services: [
        {
          id: 'sunrise-checkup',
          name: 'General Check-up',
          description: 'Routine health check and consultation',
          price: '200000.00',
          duration_minutes: 30,
        },
      ],
    });
    expect(result.matches[0].reasons).toEqual(
      expect.arrayContaining([
        expect.stringContaining('General Check-up'),
        expect.stringContaining('health check'),
        expect.stringContaining('Ho Chi Minh City'),
      ]),
    );
    expect(result.total_matched).toBeGreaterThan(0);
    expect(result.city_filter).toBe('TP.HCM');
    expect(result.city_has_clinics).toBe(true);
    expect(result.clinics_without_city).toBe(3);
    expect(result.matches.every((match) => match.clinic.id !== CLINIC_IDS.INACTIVE)).toBe(true);
    expect(result.matches.every((match) => match.clinic.id !== CLINIC_IDS.DELETED)).toBe(true);
    expect(result.matches.every((match) => match.clinic.city === 'Ho Chi Minh City')).toBe(true);
  });

  it('only uses active, non-deleted clinics and services', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['vaccination'],
      city: 'Ho Chi Minh City',
    });

    expect(result.matches.map((match) => match.clinic.name)).toEqual([
      'Sunrise Pet Clinic',
    ]);
    expect(result.matches[0].matched_services.map((item) => item.id)).toEqual([
      'sunrise-vaccination',
    ]);
    expect(result.available_services).not.toContain('Dental cleaning');
    expect(result.available_cities).toEqual(['Ho Chi Minh City']);
  });

  it('sorts by score then name and returns at most top 3 by default', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['vaccination'],
    });

    expect(result.matches.map((match) => match.clinic.name)).toEqual([
      'Clinic B',
      'Riverside Animal Care',
      'Sunrise Pet Clinic',
    ]);
    expect(result.total_matched).toBe(3);
    expect(result.matches.map((match) => match.score)).toEqual([4, 4, 4]);
  });

  it('respects a larger topN and clamps limits', () => {
    const four = recommendClinicsFromData(clinics, services, { symptoms: ['vaccination'] }, { topN: 5 });
    expect(four.matches).toHaveLength(3);

    const atLeastOne = recommendClinicsFromData(clinics, services, { symptoms: ['vaccination'] }, { topN: 0 });
    expect(atLeastOne.matches).toHaveLength(1);
  });

  it('falls back to general check-up services when no specialist service matches', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['hắt xì liên tục không rõ nguyên nhân'],
    });

    expect(result.unmatched_symptoms).toEqual(['hắt xì liên tục không rõ nguyên nhân']);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.every((match) => match.matched_on === 'general_checkup')).toBe(true);
    expect(result.matches[0].matched_services.every((item) => /general|wellness/i.test(item.name))).toBe(true);
    expect(result.matches[0].reasons.join(' ')).toContain('khám tổng quát');
    expect(result.matches[0].reasons.join(' ')).toContain('hắt xì liên tục không rõ nguyên nhân');
  });

  it('returns no matches with available data when the requested city has no clinic', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['nôn'],
      city: 'Hà Nội',
    });

    expect(result.matches).toEqual([]);
    expect(result.total_matched).toBe(0);
    expect(result.city_has_clinics).toBe(false);
    expect(result.clinics_without_city).toBe(4);
    expect(result.available_cities).toEqual(['Ho Chi Minh City']);
    expect(result.available_services).toEqual(
      expect.arrayContaining(['General Check-up', 'Vaccination', 'Grooming']),
    );
  });

  it('returns empty matches and available lists when nothing matches', () => {
    const result = recommendClinicsFromData(
      [clinics[1]],
      [services[4]],
      { symptoms: ['triệu chứng không có trong từ điển'] },
    );

    expect(result.matches).toEqual([]);
    expect(result.available_services).toEqual(['Vaccination']);
    expect(result.available_cities).toEqual([]);
  });

  it('flags emergencies and still suggests exam clinics', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['co giật'],
    });

    expect(result.emergency).toBe(true);
    expect(result.emergency_terms).toEqual(['co giat']);
    expect(result.emergency_advice).toMatch(/NGAY LẬP TỨC/);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.every((match) => match.matched_on === 'general_checkup')).toBe(true);
  });

  it('does not score by species and adds a species note', () => {
    const asDog = recommendClinicsFromData(clinics, services, {
      symptoms: ['vaccination'],
      species: 'dog',
    });
    const asUnknown = recommendClinicsFromData(clinics, services, {
      symptoms: ['vaccination'],
      species: 'unknown',
    });
    const asCat = recommendClinicsFromData(clinics, services, {
      symptoms: ['vaccination'],
      species: 'cat',
    });

    expect(asCat.matches.map((match) => match.score)).toEqual(
      asDog.matches.map((match) => match.score),
    );
    expect(asDog.species_note).toMatch(/không phân loại theo loài/);
    expect(asCat.species_note).toMatch(/không phân loại theo loài/);
    expect(asUnknown.species_note).toBeNull();
  });

  it('handles empty symptoms with the general check-up fallback', () => {
    const result = recommendClinicsFromData(clinics, services, { symptoms: [] });

    expect(result.matches.length).toBe(3);
    expect(result.matches.every((match) => match.matched_on === 'general_checkup')).toBe(true);
    expect(result.matches[0].reasons.join(' ')).not.toContain('Chưa có dịch vụ chuyên biệt');
  });

  it('matches symptoms declared on a service even when its name and description do not match', () => {
    const symptomService = service(
      'sunrise-dermatology',
      CLINIC_IDS.SUNRISE,
      'Specialist visit',
      '300000.00',
      {
        description: 'Focused consultation',
        symptoms: 'Ngứa da, rụng lông, viêm da',
      },
    );

    const result = recommendClinicsFromData(
      [clinics[2]!],
      [symptomService],
      { symptoms: ['ngứa da'] },
    );

    expect(result.unmatched_symptoms).toEqual([]);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]).toMatchObject({
      matched_on: 'symptom',
      matched_terms: ['ngứa da'],
      score: 4,
      matched_services: [
        {
          id: 'sunrise-dermatology',
          symptoms: 'Ngứa da, rụng lông, viêm da',
        },
      ],
    });
    expect(result.matches[0]!.reasons.join(' ')).toContain('Specialist visit');
  });

  it('localizes reasons, emergency advice, and species note to English when requested', () => {
    const result = recommendClinicsFromData(
      clinics,
      services,
      { symptoms: ['co giật'], city: 'TP.HCM', species: 'dog' },
      { language: 'en' },
    );

    expect(result.emergency).toBe(true);
    expect(result.emergency_advice).toMatch(/IMMEDIATELY/);
    expect(result.species_note).toMatch(/not categorized by species/);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches[0]!.reasons.join(' ')).toMatch(/Located in Ho Chi Minh City/);
    expect(result.matches[0]!.reasons.join(' ')).toMatch(/general check-up/);
    expect(result.matches[0]!.reasons.join(' ')).not.toMatch(
      /Nằm tại|Có dịch vụ|Chưa có|khám tổng quát/,
    );
  });

  it('localizes symptom-match reasons to English', () => {
    const result = recommendClinicsFromData(
      clinics,
      services,
      { symptoms: ['health check'] },
      { language: 'en' },
    );

    expect(result.matches[0]!.reasons.join(' ')).toMatch(
      /Offers "[^"]+" matching your description\/symptom "health check"/,
    );
  });

  it('matches directly against clinic descriptions and keeps the symptom match metadata', () => {
    const result = recommendClinicsFromData(clinics, services, {
      symptoms: ['companion animal'],
    });

    expect(result.matches.map((match) => match.clinic.id)).toEqual([
      CLINIC_IDS.SUNRISE,
    ]);
    expect(result.matches[0]).toMatchObject({
      matched_on: 'symptom',
      matched_terms: ['companion animal'],
      matched_services: [],
    });
    expect(result.matches[0].reasons.join(' ')).toContain(
      'Mô tả phòng khám phù hợp',
    );
  });
});

describe('ClinicRecommendationService', () => {
  const clinicRepository = {
    find: vi.fn(),
  };
  const serviceRepository = {
    find: vi.fn(),
  };
  let recommendations: ClinicRecommendationService;

  beforeEach(async () => {
    vi.clearAllMocks();
    clinicRepository.find.mockResolvedValue(
      clinics.map((item) => Object.assign(new ClinicEntity(), item)),
    );
    serviceRepository.find.mockResolvedValue(
      services.map((item) => Object.assign(new ClinicServiceEntity(), item)),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ClinicRecommendationService,
        { provide: getRepositoryToken(ClinicEntity), useValue: clinicRepository },
        {
          provide: getRepositoryToken(ClinicServiceEntity),
          useValue: serviceRepository,
        },
      ],
    }).compile();

    recommendations = moduleRef.get(ClinicRecommendationService);
  });

  it('reads active, non-deleted clinics and services then scores them', async () => {
    const result = await recommendations.recommend({
      symptoms: ['vaccination'],
      city: 'TP.HCM',
    });

    expect(clinicRepository.find).toHaveBeenCalledWith({
      where: { is_active: true, deleted_at: IsNull() },
      order: { name: 'ASC' },
    });
    expect(serviceRepository.find).toHaveBeenCalledWith({
      where: { is_active: true, deleted_at: IsNull() },
      order: { name: 'ASC' },
    });
    expect(result.matches[0]).toMatchObject({
      clinic: { name: 'Sunrise Pet Clinic' },
      score: 6,
      matched_on: 'symptom',
    });
    expect(result.matches[0].matched_services[0].price).toBe('350000.00');
  });

  it('passes the requested language through to localized results', async () => {
    const result = await recommendations.recommend(
      { symptoms: ['vaccination'], species: 'cat' },
      { language: 'en' },
    );

    expect(result.matches[0]!.reasons.join(' ')).toContain(
      'matching your description/symptom "vaccination"',
    );
    expect(result.species_note).toMatch(/not categorized by species/);
  });

  it('propagates repository errors', async () => {
    const error = new Error('database unavailable');
    clinicRepository.find.mockRejectedValue(error);

    await expect(recommendations.recommend({ symptoms: ['nôn'] })).rejects.toBe(error);
  });
});
