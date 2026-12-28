import { CHATBOT_MAX_SUB_QUERIES } from '../chatbot.constants.js';
import type { ToolName } from '../executor/tool.types.js';
import type {
  ChatSessionState,
  ChatSpecies,
} from '../session/session.types.js';
import { detectEmergencyTerms } from '../recommendation/description-matching.js';
import { findCityInText, stripCityMentions } from '../utils/city.util.js';
import {
  includesNormalizedPhrase,
  normalizeText,
} from '../utils/text-normalize.util.js';
import type {
  PlannerArgs,
  PlannerClarification,
  PlannedSubQuery,
} from './planner.schemas.js';

export interface RulePlannerInput {
  message: string;
  state?: ChatSessionState | null;
}

export interface RulePlannerOutput {
  subQueries: PlannedSubQuery[];
  clarification: PlannerClarification | null;
}

/**
 * Các cụm từ đã bỏ dấu. So khớp theo ranh giới từ bằng includesNormalizedPhrase.
 */
const GREETING_PHRASES = [
  'xin chao',
  'chao ban',
  'chao shop',
  'hello',
  'hi',
  'hey',
  'cam on',
  'thank',
  'thanks',
  'tam biet',
  'bye',
];

const CONTACT_INTENT_PHRASES = [
  'dia chi',
  'so dien thoai',
  'sdt',
  'dien thoai',
  'email',
  'lien he',
  'thong tin lien he',
  'o dau',
  'thong tin phong kham',
  'thong tin cua phong kham',
];

const CLINIC_INTENT_PHRASES = [
  'phong kham',
  'clinic',
  'benh vien',
  'danh sach phong',
  'tim phong',
  'co so thu y',
  'gan day',
  'gan toi',
  'o thanh pho',
  'tren dia ban',
  'phong nao',
];

const PRICE_INTENT_PHRASES = [
  'gia bao nhieu',
  'bao nhieu tien',
  'bang gia',
  'chi phi',
  'gia ca',
  'gia dich vu',
  'gia kham',
  'gia tiem',
  'gia tam',
  'het bao nhieu',
  'bao nhieu',
  'price',
  'cost',
];

const SERVICE_INTENT_PHRASES = [
  'dich vu',
  'service',
  'services',
  'cung cap',
  'co lam',
  'nhan lam',
];

const REFERENCE_CLINIC_PHRASES = [
  'phong do',
  'phong kham do',
  'phong nay',
  'phong dau',
  'phong thu',
  'dau tien do',
  'dau tien',
  'phong kham dau tien',
  'o do',
  'co so do',
  'clinic do',
  'noi do',
  'phong vua',
  'co so nay',
  'phong ay',
  'cho do',
];

const RECOMMEND_INTENT_PHRASES = [
  'nen di',
  'di dau',
  'kham o dau',
  'chua o dau',
  'goi y',
  'phu hop',
  'tot nhat',
  'nen dua',
];

const SYMPTOM_SIGNAL_PHRASES = [
  'bi benh',
  'benh gi',
  'trieu chung',
  'kham benh',
  'chua benh',
  'bi gi',
];

const DOG_PHRASES = [
  'dog',
  'dogs',
  'puppy',
  'puppies',
  'canine',
  'cun',
  'cau vang',
  'con cho',
  'be cho',
  'chu cho',
  'cho nha',
  'cho ta',
  'cho tay',
];

const CAT_PHRASES = [
  'cat',
  'cats',
  'kitten',
  'kittens',
  'feline',
  'meo',
  'con meo',
  'be meo',
  'meo con',
  'meo nha',
  'meo ta',
];

/** Từ khoá dịch vụ người dùng có thể dùng → keyword gửi cho search_services. */
const SERVICE_KEYWORD_RULES: Array<{ keyword: string; phrases: string[] }> = [
  {
    keyword: 'tiêm phòng',
    phrases: [
      'tiem phong',
      'vaccine',
      'vaccination',
      'tiem ngua',
      'tiem chung',
      'tiem dai',
      'rabies',
      'tiem',
    ],
  },
  {
    keyword: 'khám tổng quát',
    phrases: [
      'kham tong quat',
      'kham suc khoe',
      'general check up',
      'general checkup',
      'check up',
      'checkup',
      'wellness',
      'suc khoe dinh ky',
      'tam soat',
    ],
  },
  {
    keyword: 'nha khoa',
    phrases: [
      'cao rang',
      'sau rang',
      'dau rang',
      'dental',
      'teeth',
      'tooth',
      'rang mieng',
      'hoi mieng',
      'viem loi',
      'nha khoa',
    ],
  },
  {
    keyword: 'tắm tỉa lông',
    phrases: [
      'tia long',
      'cat long',
      'cat mong',
      'tam rua',
      'tam cho',
      'tam meo',
      'grooming',
      'groom',
      'spa',
    ],
  },
];

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) =>
    includesNormalizedPhrase(normalized, phrase),
  );
}

function detectSpecies(normalized: string): ChatSpecies | null {
  const dog = hasAnyPhrase(normalized, DOG_PHRASES);
  const cat = hasAnyPhrase(normalized, CAT_PHRASES);

  if (dog && cat) {
    return 'unknown';
  }

  if (dog) {
    return 'dog';
  }

  if (cat) {
    return 'cat';
  }

  return null;
}

function detectServiceKeyword(normalized: string): string | null {
  for (const rule of SERVICE_KEYWORD_RULES) {
    if (hasAnyPhrase(normalized, rule.phrases)) {
      return rule.keyword;
    }
  }

  return null;
}

/**
 * Rule fallback không còn bộ từ điển triệu chứng. Khi câu có dấu hiệu mô tả
 * tình trạng (cấp cứu, "bị ...", hoặc cụm tín hiệu bệnh), chuyển nguyên câu đã
 * bỏ tên thành phố làm symptoms để tool so khớp trực tiếp với mô tả dữ liệu.
 */
function extractSymptoms(normalized: string): string[] {
  const stripped = stripCityMentions(normalized).trim();
  return stripped ? [stripped] : [];
}

/**
 * Planner dự phòng (rule-based) khi Groq lỗi/timeout/output không sửa được.
 * Chỉ nhận diện ý định cơ bản (dịch vụ/giá, phòng khám/liên hệ, tham chiếu
 * phòng khám ở lượt trước, mô tả triệu chứng); vẫn gọi tool thật để
 * Synthesizer trả lời dựa trên dữ liệu DB, không bịa.
 */
export function planWithRules({
  message,
  state,
}: RulePlannerInput): RulePlannerOutput {
  const normalized = normalizeText(message);

  if (!normalized) {
    return { subQueries: [], clarification: null };
  }

  const detectedCity = findCityInText(message);
  const city = detectedCity ?? state?.last_filters.city ?? null;
  const stateClinics = state?.last_clinics ?? [];
  const mentionedClinic =
    stateClinics.find((clinic) =>
      includesNormalizedPhrase(normalized, normalizeText(clinic.name)),
    ) ?? null;
  const referencesClinic = hasAnyPhrase(normalized, REFERENCE_CLINIC_PHRASES);
  const referencedClinicId =
    mentionedClinic?.id ??
    (referencesClinic ? state?.last_clinic_id ?? null : null);
  const referencedClinicName =
    mentionedClinic?.name ??
    (referencedClinicId
      ? stateClinics.find((clinic) => clinic.id === referencedClinicId)?.name ??
        null
      : null);

  const stripped = stripCityMentions(normalized);
  const emergencyTerms = detectEmergencyTerms(stripped);
  const hasSymptoms =
    emergencyTerms.length > 0 ||
    includesNormalizedPhrase(stripped, 'bi') ||
    hasAnyPhrase(stripped, SYMPTOM_SIGNAL_PHRASES);
  const symptoms = hasSymptoms ? extractSymptoms(normalized) : [];

  const serviceKeyword = detectServiceKeyword(stripped);
  const wantsPrice = hasAnyPhrase(stripped, PRICE_INTENT_PHRASES);
  const wantsServiceGeneric = hasAnyPhrase(stripped, SERVICE_INTENT_PHRASES);
  const wantsService =
    serviceKeyword !== null || wantsPrice || wantsServiceGeneric;
  const wantsClinicList = hasAnyPhrase(stripped, CLINIC_INTENT_PHRASES);
  const wantsContact = hasAnyPhrase(stripped, CONTACT_INTENT_PHRASES);
  const wantsRecommend =
    hasAnyPhrase(stripped, RECOMMEND_INTENT_PHRASES) ||
    hasAnyPhrase(stripped, SYMPTOM_SIGNAL_PHRASES);

  const greeting =
    hasAnyPhrase(normalized, GREETING_PHRASES) &&
    !hasSymptoms &&
    !wantsService &&
    !wantsClinicList &&
    !wantsContact &&
    !wantsRecommend;

  if (greeting) {
    return { subQueries: [], clarification: null };
  }

  const subQueries: PlannedSubQuery[] = [];
  const add = (tool: ToolName, partial: Partial<PlannerArgs>): void => {
    if (subQueries.length >= CHATBOT_MAX_SUB_QUERIES) {
      return;
    }

    subQueries.push({
      id: `q${subQueries.length + 1}`,
      tool,
      args: {
        name: null,
        city: null,
        clinic_id: null,
        clinic_name: null,
        keyword: null,
        symptoms: [],
        species: null,
        ...partial,
      },
    });
  };

  const species = detectSpecies(stripped) ??
    state?.last_filters.species ??
    null;

  // 1. Triệu chứng (hoặc ý định nhờ gợi ý phòng khám) → recommend_clinics.
  if (hasSymptoms || (wantsRecommend && !wantsService && !wantsClinicList)) {
    add('recommend_clinics', {
      symptoms,
      city,
      species: species ?? 'unknown',
    });
  }

  // 2. Tham chiếu phòng khám đã nhắc ở lượt trước.
  if (referencedClinicId) {
    if (wantsService) {
      add('list_clinic_services', {
        clinic_id: referencedClinicId,
        clinic_name: referencedClinicName,
      });
    } else if (wantsContact || !hasSymptoms) {
      add('get_clinic_details', {
        clinic_id: referencedClinicId,
        clinic_name: referencedClinicName,
      });
    }
  }

  // 3. Hỏi dịch vụ/giá (không gắn với phòng khám cụ thể đã biết).
  if (wantsService && !(referencedClinicId && (wantsService || wantsContact))) {
    add('search_services', {
      keyword: serviceKeyword ?? 'dịch vụ',
      city,
    });
  }

  // 4. Tìm/danh sách phòng khám hoặc hỏi địa chỉ/liên hệ chung.
  if (
    !hasSymptoms &&
    !wantsService &&
    !wantsRecommend &&
    !referencedClinicId &&
    (wantsClinicList || wantsContact || city !== null)
  ) {
    add('search_clinics', { name: null, city });
  }

  return { subQueries, clarification: null };
}
