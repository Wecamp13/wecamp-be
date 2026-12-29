import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, type Repository } from 'typeorm';
import { ClinicEntity } from '../../clinics/entities/clinic.entity.js';
import { ClinicServiceEntity } from '../../clinic-services/entities/clinic-service.entity.js';
import { citiesMatch } from '../utils/city.util.js';
import {
  RECOMMENDATION_STOPWORDS,
  textMatchesQuery,
} from '../utils/description-match.util.js';
import {
  getChatLanguage,
  localizeChatText,
  type ChatLanguage,
} from '../utils/language.util.js';
import {
  detectEmergencyTerms,
  getEmergencyAdvice,
  isGeneralExamService,
  normalizeSymptomList,
} from './description-matching.js';

export const DEFAULT_RECOMMENDATION_TOP_N = 3;
export const MAX_RECOMMENDATION_TOP_N = 5;

export type Species = 'dog' | 'cat' | 'other' | 'unknown';

export interface RecommendClinicsInput {
  symptoms: string[];
  city?: string | null;
  species?: Species | null;
}

export interface RecommendationOptions {
  topN?: number;
  /** Ngôn ngữ dùng cho lý do gợi ý, cảnh báo và ghi chú do tool sinh ra. */
  language?: ChatLanguage;
}

/** Phần dữ liệu clinic cần để chấm điểm (khớp với ClinicEntity). */
export interface RecommendationClinicRecord {
  id: string;
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  is_active: boolean;
  deleted_at?: Date | null;
}

/** Phần dữ liệu service cần để chấm điểm (khớp với ClinicServiceEntity). */
export interface RecommendationServiceRecord {
  id: string;
  clinic_id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  price: string;
  duration_minutes: number;
  is_active: boolean;
  deleted_at?: Date | null;
}

export interface RecommendationClinic {
  id: string;
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
}

export interface RecommendationService {
  id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  price: string;
  duration_minutes: number;
}

export type RecommendationMatchedOn = 'symptom' | 'general_checkup';

export interface ClinicRecommendationMatch {
  clinic: RecommendationClinic;
  matched_services: RecommendationService[];
  reasons: string[];
  score: number;
  matched_on: RecommendationMatchedOn;
  /** Các triệu chứng/từ khoá người dùng khớp với mô tả phòng khám/dịch vụ. */
  matched_terms: string[];
}

export interface ClinicRecommendationResult {
  matches: ClinicRecommendationMatch[];
  total_matched: number;
  emergency: boolean;
  emergency_terms: string[];
  emergency_advice: string | null;
  city_filter: string | null;
  city_has_clinics: boolean;
  /** Số phòng khám đang hoạt động không thuộc thành phố người dùng yêu cầu. */
  clinics_without_city: number;
  available_cities: string[];
  available_services: string[];
  species_note: string | null;
  unmatched_symptoms: string[];
  top_n: number;
}

interface InternalCandidate {
  clinic: RecommendationClinicRecord;
  services: RecommendationServiceRecord[];
  reasons: string[];
  score: number;
  matchedOn: RecommendationMatchedOn;
  matchedTerms: string[];
}

function toClinic(record: RecommendationClinicRecord): RecommendationClinic {
  return {
    id: record.id,
    name: record.name,
    description: record.description ?? null,
    address: record.address ?? null,
    city: record.city ?? null,
    phone: record.phone ?? null,
    email: record.email ?? null,
    logo_url: record.logo_url ?? null,
  };
}

function toService(record: RecommendationServiceRecord): RecommendationService {
  return {
    id: record.id,
    name: record.name,
    description: record.description ?? null,
    symptoms: record.symptoms ?? null,
    // Giữ nguyên string từ DB, không tự đổi đơn vị/tiền tệ.
    price: record.price,
    duration_minutes: record.duration_minutes,
  };
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values)).sort((left, right) =>
    left.localeCompare(right, 'vi'),
  );
}

function formatQuotedList(values: readonly string[]): string {
  return values.map((value) => `"${value}"`).join(', ');
}

function resolveTopN(options: RecommendationOptions): number {
  const requested = options.topN ?? DEFAULT_RECOMMENDATION_TOP_N;

  if (!Number.isInteger(requested)) {
    return DEFAULT_RECOMMENDATION_TOP_N;
  }

  return Math.min(Math.max(requested, 1), MAX_RECOMMENDATION_TOP_N);
}

function buildClinicMatchText(clinic: RecommendationClinicRecord): string {
  return [clinic.name, clinic.description ?? ''].filter(Boolean).join(' ');
}

function buildServiceMatchText(service: RecommendationServiceRecord): string {
  return [service.name, service.description ?? '', service.symptoms ?? '']
    .filter(Boolean)
    .join(' ');
}

/**
 * Hàm thuần chấm điểm gợi ý phòng khám từ dữ liệu clinics + clinic_services
 * hiện có (không gọi mạng, không đọc DB trực tiếp, không dùng từ điển/ontology).
 *
 * Quy tắc:
 * - Chỉ xét clinic/service đang active và chưa xoá mềm.
 * - So khớp trực tiếp triệu chứng/từ khoá với tên + description của clinic và
 *   tên + description + symptoms của service (không phân biệt dấu, hoa thường;
 *   ưu tiên khớp cụm, sau đó token).
 * - Mỗi từ khoá của người dùng khớp mô tả clinic hoặc service: +3 một lần;
 *   mỗi service khớp thêm: +1.
 * - Đúng thành phố người dùng yêu cầu: +2.
 * - Không cộng/trừ theo loài vì DB không có dữ liệu phân loại loài.
 * - Không có service chuyên biệt nào khớp → fallback clinic có dịch vụ khám
 *   tổng quát / tư vấn, gắn matched_on = "general_checkup".
 * - Có thành phố nhưng không clinic nào ở đó → matches rỗng, trả danh sách
 *   thành phố/dịch vụ hiện có để trả lời thật.
 */
export function recommendClinicsFromData(
  clinicsInput: readonly RecommendationClinicRecord[],
  servicesInput: readonly RecommendationServiceRecord[],
  input: RecommendClinicsInput,
  options: RecommendationOptions = {},
): ClinicRecommendationResult {
  const topN = resolveTopN(options);
  const language = getChatLanguage(options.language);
  const localize = (vietnamese: string, english: string) =>
    localizeChatText(language, vietnamese, english);
  const symptoms = normalizeSymptomList(input.symptoms ?? []);
  const symptomText = symptoms.join(' ');
  const emergencyTerms = detectEmergencyTerms(symptomText);

  const activeClinics = clinicsInput
    .filter((clinic) => clinic.is_active && !clinic.deleted_at)
    .sort((left, right) => left.name.localeCompare(right.name, 'vi'));

  const activeClinicIds = new Set(activeClinics.map((clinic) => clinic.id));
  const activeServices = servicesInput
    .filter(
      (service) =>
        service.is_active &&
        !service.deleted_at &&
        activeClinicIds.has(service.clinic_id),
    )
    .sort((left, right) => left.name.localeCompare(right.name, 'vi'));

  const servicesByClinic = new Map<string, RecommendationServiceRecord[]>();

  for (const service of activeServices) {
    const list = servicesByClinic.get(service.clinic_id) ?? [];
    list.push(service);
    servicesByClinic.set(service.clinic_id, list);
  }

  const clinicMatchTexts = new Map(
    activeClinics.map((clinic) => [clinic.id, buildClinicMatchText(clinic)]),
  );
  const serviceMatchTexts = new Map(
    activeServices.map((service) => [
      service.id,
      buildServiceMatchText(service),
    ]),
  );

  const unmatchedSymptoms = symptoms.filter((symptom) => {
    const matchesClinicDescription = activeClinics.some((clinic) =>
      textMatchesQuery(
        symptom,
        clinicMatchTexts.get(clinic.id),
        RECOMMENDATION_STOPWORDS,
      ),
    );

    if (matchesClinicDescription) {
      return false;
    }

    return !activeServices.some((service) =>
      textMatchesQuery(
        symptom,
        serviceMatchTexts.get(service.id),
        RECOMMENDATION_STOPWORDS,
      ),
    );
  });

  const availableCities = uniqueSorted(
    activeClinics
      .map((clinic) => clinic.city?.trim() ?? '')
      .filter((city) => city.length > 0),
  );
  const availableServices = uniqueSorted(
    activeServices.map((service) => service.name.trim()).filter(Boolean),
  );

  const cityFilter = input.city?.trim() || null;
  const scopedClinics = cityFilter
    ? activeClinics.filter((clinic) => citiesMatch(clinic.city, cityFilter))
    : activeClinics;
  const cityHasClinics = !cityFilter || scopedClinics.length > 0;
  const clinicsWithoutCity = cityFilter
    ? activeClinics.length - scopedClinics.length
    : 0;
  const speciesNote =
    input.species && input.species !== 'unknown'
      ? localize(
          'Dữ liệu dịch vụ hiện tại không phân loại theo loài; kết quả được tổng hợp theo triệu chứng và khu vực.',
          'Current service data is not categorized by species; results are based on symptoms and location.',
        )
      : null;

  const baseResult = {
    emergency: emergencyTerms.length > 0,
    emergency_terms: emergencyTerms,
    emergency_advice:
      emergencyTerms.length > 0 ? getEmergencyAdvice(language) : null,
    city_filter: cityFilter,
    city_has_clinics: cityHasClinics,
    clinics_without_city: clinicsWithoutCity,
    available_cities: availableCities,
    available_services: availableServices,
    species_note: speciesNote,
    unmatched_symptoms: unmatchedSymptoms,
    top_n: topN,
  };

  if (!cityHasClinics) {
    return {
      ...baseResult,
      matches: [],
      total_matched: 0,
    };
  }

  const candidates: InternalCandidate[] = [];

  for (const clinic of scopedClinics) {
    const services = servicesByClinic.get(clinic.id) ?? [];

    if (services.length === 0) {
      continue;
    }

    const matchedServices = new Map<string, RecommendationServiceRecord>();
    const matchedTerms: string[] = [];
    const reasons: string[] = [];
    let score = 0;
    const clinicMatchText = clinicMatchTexts.get(clinic.id) ?? '';

    for (const symptom of symptoms) {
      const matchingServices = services.filter((service) =>
        textMatchesQuery(
          symptom,
          serviceMatchTexts.get(service.id),
          RECOMMENDATION_STOPWORDS,
        ),
      );
      const matchesClinicDescription = textMatchesQuery(
        symptom,
        clinicMatchText,
        RECOMMENDATION_STOPWORDS,
      );

      if (matchingServices.length === 0 && !matchesClinicDescription) {
        continue;
      }

      score += 3;
      matchedTerms.push(symptom);

      if (matchingServices.length > 0) {
        for (const service of matchingServices) {
          if (!matchedServices.has(service.id)) {
            matchedServices.set(service.id, service);
            score += 1;
          }
        }

        reasons.push(
          localize(
            `Có dịch vụ ${formatQuotedList(matchingServices.map((service) => service.name))} phù hợp với mô tả/triệu chứng ${formatQuotedList([symptom])}`,
            `Offers ${formatQuotedList(matchingServices.map((service) => service.name))} matching your description/symptom ${formatQuotedList([symptom])}`,
          ),
        );
      }

      if (matchesClinicDescription) {
        reasons.push(
          localize(
            `Mô tả phòng khám phù hợp với mô tả/triệu chứng ${formatQuotedList([symptom])}`,
            `Clinic description matches your description/symptom ${formatQuotedList([symptom])}`,
          ),
        );
      }
    }

    if (matchedTerms.length === 0) {
      continue;
    }

    const cityMatches = Boolean(
      cityFilter && clinic.city && citiesMatch(clinic.city, cityFilter),
    );

    if (cityMatches) {
      score += 2;
      reasons.push(
        localize(
          `Nằm tại ${clinic.city}, đúng khu vực bạn tìm`,
          `Located in ${clinic.city}, in your requested area`,
        ),
      );
    }

    if (unmatchedSymptoms.length > 0) {
      reasons.push(
        localize(
          `Chưa có dịch vụ chuyên biệt cho triệu chứng ${formatQuotedList(unmatchedSymptoms)} trong dữ liệu hiện có; phòng khám này có thể thăm khám ban đầu`,
          `No specialized service for symptom ${formatQuotedList(unmatchedSymptoms)} is available in current data; this clinic can provide an initial consultation`,
        ),
      );
    }

    candidates.push({
      clinic,
      services: [...matchedServices.values()],
      reasons,
      score,
      matchedOn: 'symptom',
      matchedTerms,
    });
  }

  // Không có clinic nào khớp dịch vụ chuyên biệt → fallback khám tổng quát.
  if (candidates.length === 0) {
    for (const clinic of scopedClinics) {
      const services = servicesByClinic.get(clinic.id) ?? [];
      const examServices = services.filter((service) =>
        isGeneralExamService(service.name, service.description),
      );

      if (examServices.length === 0) {
        continue;
      }

      let score = examServices.length;
      const reasons = [
        localize(
          `Có dịch vụ ${formatQuotedList(examServices.map((service) => service.name))} để khám tổng quát / tư vấn ban đầu`,
          `Offers ${formatQuotedList(examServices.map((service) => service.name))} for a general check-up / initial consultation`,
        ),
      ];

      const cityMatches = Boolean(
        cityFilter && clinic.city && citiesMatch(clinic.city, cityFilter),
      );

      if (cityMatches) {
        score += 2;
        reasons.push(
          localize(
            `Nằm tại ${clinic.city}, đúng khu vực bạn tìm`,
            `Located in ${clinic.city}, in your requested area`,
          ),
        );
      }

      if (symptoms.length > 0) {
        reasons.push(
          localize(
            `Chưa có dịch vụ chuyên biệt cho triệu chứng ${formatQuotedList(symptoms)} trong dữ liệu hiện có`,
            `No specialized service for symptom ${formatQuotedList(symptoms)} is available in current data`,
          ),
        );
      }

      candidates.push({
        clinic,
        services: examServices,
        reasons,
        score,
        matchedOn: 'general_checkup',
        matchedTerms: [],
      });
    }
  }

  candidates.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }

    return left.clinic.name.localeCompare(right.clinic.name, 'vi');
  });

  return {
    ...baseResult,
    matches: candidates.slice(0, topN).map((candidate) => ({
      clinic: toClinic(candidate.clinic),
      matched_services: candidate.services.map(toService),
      reasons: candidate.reasons,
      score: candidate.score,
      matched_on: candidate.matchedOn,
      matched_terms: candidate.matchedTerms,
    })),
    total_matched: candidates.length,
  };
}

@Injectable()
export class ClinicRecommendationService {
  constructor(
    @InjectRepository(ClinicEntity)
    private readonly clinics: Repository<ClinicEntity>,
    @InjectRepository(ClinicServiceEntity)
    private readonly clinicServices: Repository<ClinicServiceEntity>,
  ) {}

  /**
   * Chỉ đọc dữ liệu phòng khám/dịch vụ đang active; so khớp trực tiếp theo
   * tên + mô tả + triệu chứng phù hợp của dịch vụ, không dùng bảng kiến
   * thức/ontology.
   */
  async recommend(
    input: RecommendClinicsInput,
    options: RecommendationOptions = {},
  ): Promise<ClinicRecommendationResult> {
    const [clinics, services] = await Promise.all([
      this.clinics.find({
        where: { is_active: true, deleted_at: IsNull() },
        order: { name: 'ASC' },
      }),
      this.clinicServices.find({
        where: { is_active: true, deleted_at: IsNull() },
        order: { name: 'ASC' },
      }),
    ]);

    return recommendClinicsFromData(clinics, services, input, options);
  }
}
