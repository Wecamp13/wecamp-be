import {
  includesNormalizedPhrase,
  normalizeText,
} from './text-normalize.util.js';

export interface CityAliasGroup {
  canonical: string;
  aliases: string[];
}

/**
 * Các cách gọi phổ biến của thành phố Việt Nam. Alias đã được chuẩn hoá không dấu.
 * Dùng để so khớp thành phố người dùng nhập ("TP.HCM", "Sài Gòn", "Hà Nội") với
 * `clinics.city` trong DB ("Ho Chi Minh City", "Ha Noi", ...).
 */
export const CITY_ALIAS_GROUPS: CityAliasGroup[] = [
  {
    canonical: 'Ho Chi Minh City',
    aliases: [
      'ho chi minh',
      'ho chi minh city',
      'thanh pho ho chi minh',
      'tp hcm',
      'tphcm',
      'tp hcm city',
      'hcm',
      'hcmc',
      'sai gon',
      'saigon',
      'sg',
    ],
  },
  {
    canonical: 'Ha Noi',
    aliases: ['ha noi', 'hanoi', 'hn', 'thu do ha noi'],
  },
  {
    canonical: 'Da Nang',
    aliases: ['da nang', 'danang'],
  },
  {
    canonical: 'Can Tho',
    aliases: ['can tho', 'cantho'],
  },
  {
    canonical: 'Hai Phong',
    aliases: ['hai phong', 'haiphong'],
  },
  {
    canonical: 'Hue',
    aliases: ['hue', 'thua thien hue'],
  },
  {
    canonical: 'Nha Trang',
    aliases: ['nha trang', 'khanh hoa'],
  },
  {
    canonical: 'Vung Tau',
    aliases: ['vung tau', 'ba ria vung tau'],
  },
  {
    canonical: 'Bien Hoa',
    aliases: ['bien hoa', 'dong nai'],
  },
  {
    canonical: 'Binh Duong',
    aliases: ['binh duong', 'thu dau mot'],
  },
  {
    canonical: 'Da Lat',
    aliases: ['da lat', 'dalat', 'lam dong'],
  },
];

const ALL_CITY_PHRASES: Array<{ canonical: string; alias: string }> =
  CITY_ALIAS_GROUPS.flatMap((group) =>
    [group.canonical, ...group.aliases].map((alias) => ({
      canonical: group.canonical,
      alias: normalizeText(alias),
    })),
  );

/**
 * Trả về các biến thể đã chuẩn hoá của một thành phố: chính nó + alias cùng nhóm.
 */
export function expandCityAliases(city: string): string[] {
  const normalized = normalizeText(city);

  if (!normalized) {
    return [];
  }

  const group = CITY_ALIAS_GROUPS.find((candidate) =>
    [candidate.canonical, ...candidate.aliases].some(
      (alias) => normalizeText(alias) === normalized,
    ),
  );

  if (!group) {
    return [normalized];
  }

  return Array.from(
    new Set([normalized, ...group.aliases.map((alias) => normalizeText(alias))]),
  );
}

/**
 * Hai tên thành phố có cùng khu vực không (bỏ dấu, hỗ trợ alias).
 */
export function citiesMatch(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const normalizedLeft = normalizeText(left ?? '');
  const normalizedRight = normalizeText(right ?? '');

  if (!normalizedLeft || !normalizedRight) {
    return false;
  }

  if (normalizedLeft === normalizedRight) {
    return true;
  }

  const leftAliases = expandCityAliases(normalizedLeft);
  const rightAliases = expandCityAliases(normalizedRight);

  if (leftAliases.some((alias) => rightAliases.includes(alias))) {
    return true;
  }

  // "Ho Chi Minh" / "Ho Chi Minh City": một bên là cụm con của bên kia.
  return (
    includesNormalizedPhrase(normalizedLeft, normalizedRight) ||
    includesNormalizedPhrase(normalizedRight, normalizedLeft)
  );
}

/**
 * Xoá tên thành phố khỏi văn bản đã chuẩn hoá, tránh việc "Hồ Chí Minh" bị
 * hiểu nhầm là triệu chứng "ho". Trả về văn bản đã chuẩn hoá.
 */
export function stripCityMentions(normalizedText: string): string {
  let result = ` ${normalizedText} `;

  for (const { alias } of [...ALL_CITY_PHRASES].sort(
    (left, right) => right.alias.length - left.alias.length,
  )) {
    result = result.split(` ${alias} `).join(' ');
  }

  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Tìm thành phố được nhắc tới trong câu người dùng.
 * Ưu tiên alias dài nhất để "TP.HCM" / "Hồ Chí Minh" không bị nhầm.
 */
export function findCityInText(text: string): string | null {
  const normalized = normalizeText(text);

  if (!normalized) {
    return null;
  }

  const match = [...ALL_CITY_PHRASES]
    .sort((left, right) => right.alias.length - left.alias.length)
    .find(({ alias }) => includesNormalizedPhrase(normalized, alias));

  return match?.canonical ?? null;
}
