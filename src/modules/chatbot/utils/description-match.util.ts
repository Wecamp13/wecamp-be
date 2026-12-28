import {
  includesNormalizedPhrase,
  normalizeText,
} from './text-normalize.util.js';

/**
 * Từ dừng cơ bản khi so khớp từ khoá/triệu chứng với tên và mô tả phòng khám,
 * dịch vụ. Không chứa bất kỳ ánh xạ triệu chứng → dịch vụ nào.
 */
const BASE_STOPWORDS = new Set([
  // Tiếng Việt: hư từ, đại từ, từ chỉ loài.
  'a',
  'anh',
  'ba',
  'bi',
  'cac',
  'can',
  'chi',
  'cho',
  'co',
  'cua',
  'dang',
  'do',
  'duoc',
  'giup',
  'hoi',
  'khong',
  'la',
  'ma',
  'meo',
  'minh',
  'mot',
  'muon',
  'nay',
  'nha',
  'nhe',
  'nhung',
  'o',
  'qua',
  'rat',
  'sao',
  'tai',
  'the',
  'thi',
  'toi',
  'va',
  'van',
  'voi',
  // Tiếng Anh: mạo từ, giới từ, đại từ, từ chỉ loài.
  'and',
  'animal',
  'animals',
  'are',
  'cat',
  'cats',
  'clinic',
  'companion',
  'dog',
  'dogs',
  'for',
  'has',
  'have',
  'how',
  'i',
  'in',
  'is',
  'it',
  'many',
  'much',
  'my',
  'of',
  'on',
  'or',
  'pet',
  'pets',
  'the',
  'this',
  'to',
  'we',
  'what',
  'with',
  'you',
]);

/**
 * Từ dừng thêm khi so khớp câu mô tả tự nhiên của người dùng (kể cả rule
 * fallback) với mô tả phòng khám/dịch vụ, tránh các từ chỉ ý định hỏi.
 */
export const RECOMMENDATION_STOPWORDS = new Set([
  ...BASE_STOPWORDS,
  'bao',
  'bang',
  'benh',
  'chi',
  'danh',
  'day',
  'dich',
  'gia',
  'hoi',
  'kham',
  'kia',
  'mang',
  'nhieu',
  'phi',
  'phong',
  'quat',
  'sach',
  'tim',
  'tien',
  'tong',
  'tu',
  'van',
  'vien',
  'vu',
  'xem',
]);

function tokenize(input: string): string[] {
  const normalized = normalizeText(input);
  return normalized ? normalized.split(' ') : [];
}

/**
 * So khớp một từ khoá/triệu chứng với văn bản tên + mô tả (không phân biệt
 * dấu, hoa thường). Ưu tiên khớp nguyên cụm; nếu không thì khớp theo token có
 * nghĩa (từ ≥ 2 ký tự, không nằm trong stopwords). Tiền tố token ≥ 4 ký tự
 * được chấp nhận để đơn giản xử lý số nhiều tiếng Anh (vaccine/vaccines).
 */
export function textMatchesQuery(
  query: string,
  targetText: string | null | undefined,
  stopwords: ReadonlySet<string> = BASE_STOPWORDS,
): boolean {
  const normalizedQuery = normalizeText(query);
  const normalizedTarget = normalizeText(targetText ?? '');

  if (!normalizedQuery || !normalizedTarget) {
    return false;
  }

  if (includesNormalizedPhrase(normalizedTarget, normalizedQuery)) {
    return true;
  }

  const queryTokens = tokenize(query).filter(
    (token) => token.length >= 2 && !stopwords.has(token),
  );

  if (queryTokens.length === 0) {
    return false;
  }

  const targetTokens = tokenize(targetText ?? '');

  return queryTokens.some((queryToken) =>
    targetTokens.some(
      (targetToken) =>
        targetToken === queryToken ||
        (queryToken.length >= 4 && targetToken.startsWith(queryToken)),
    ),
  );
}
