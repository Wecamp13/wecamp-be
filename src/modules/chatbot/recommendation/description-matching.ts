import type { ChatLanguage } from '../utils/language.util.js';
import {
  includesNormalizedPhrase,
  normalizeText,
} from '../utils/text-normalize.util.js';

/** Các alias của nhóm dịch vụ khám tổng quát / tư vấn ban đầu. */
export const GENERAL_EXAM_SERVICE_TERMS: readonly string[] = [
  'general check up',
  'general checkup',
  'general consultation',
  'consultation',
  'wellness check',
  'wellness exam',
  'wellness',
  'health check',
  'check up',
  'checkup',
  'physical exam',
  'physical examination',
  'kham tong quat',
  'kham suc khoe',
  'tham kham',
  'tu van',
];

/** Các cụm từ cảnh báo cấp cứu (đã bỏ dấu). */
export const EMERGENCY_TERMS: readonly string[] = [
  'co giat',
  'co giong',
  'kho tho',
  'kho thon',
  'ngung tho',
  'ngung tim',
  'tim ngung',
  'ngo doc',
  'bat tinh',
  'ngat xiu',
  'bi ngat',
  'chay mau nhieu',
  'chay mau khong cam',
  'soc phan ve',
  'soc nhiet',
  'tai nan',
  'nuot di vat',
  'dinh di vat',
  'hoa chat',
  'thuoc chuot',
  'seizure',
  'seizures',
  'convulsion',
  'convulsions',
  'difficulty breathing',
  'trouble breathing',
  'not breathing',
  'poisoning',
  'poisoned',
  'unconscious',
  'heavy bleeding',
  'bleeding heavily',
  'bleeding a lot',
  'shock',
];

export const EMERGENCY_ADVICE =
  'Tình trạng này có dấu hiệu cấp cứu. Hãy đưa thú cưng đến phòng khám thú y ' +
  'hoặc bệnh viện thú y gần nhất có cấp cứu NGAY LẬP TỨC và gọi trước để báo ' +
  'tình trạng. Không tự cho thuốc, không chờ theo dõi thêm.';

export const EMERGENCY_ADVICE_EN =
  'These signs may indicate an emergency. Take your pet to the nearest ' +
  'veterinary clinic or animal hospital with emergency care IMMEDIATELY and ' +
  'call ahead to report the condition. Do not give medication and do not wait ' +
  'to monitor further.';

export function getEmergencyAdvice(language: ChatLanguage = 'vi'): string {
  return language === 'en' ? EMERGENCY_ADVICE_EN : EMERGENCY_ADVICE;
}

/** Tìm các cụm từ cảnh báo cấp cứu trong đoạn văn. */
export function detectEmergencyTerms(text: string): string[] {
  const normalized = normalizeText(text);

  if (!normalized) {
    return [];
  }

  return EMERGENCY_TERMS.filter((term) =>
    includesNormalizedPhrase(normalized, term),
  );
}

/** Dịch vụ có thuộc nhóm khám tổng quát / tư vấn ban đầu không. */
export function isGeneralExamService(
  serviceName: string,
  serviceDescription?: string | null,
): boolean {
  const serviceText = normalizeText(
    `${serviceName} ${serviceDescription ?? ''}`,
  );

  if (!serviceText) {
    return false;
  }

  return GENERAL_EXAM_SERVICE_TERMS.some((term) =>
    includesNormalizedPhrase(serviceText, term),
  );
}

/**
 * Gộp danh sách triệu chứng người dùng: bỏ rỗng, trùng lặp (không phân biệt
 * dấu/hoa thường), giữ nguyên chữ người dùng để hiển thị lại trong lý do.
 */
export function normalizeSymptomList(symptoms: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const symptom of symptoms) {
    const trimmed = symptom.trim();
    const key = normalizeText(trimmed);

    if (!trimmed || !key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(trimmed);
  }

  return result;
}
