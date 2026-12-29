import { normalizeText } from './text-normalize.util.js';

export type ChatLanguage = 'vi' | 'en';

export const DEFAULT_CHAT_LANGUAGE: ChatLanguage = 'vi';

/**
 * Ký tự có dấu đặc trưng của tiếng Việt (không phải chỉ dấu Latin thông thường
 * như é/è/ê của tiếng Pháp). Chỉ cần một ký tự loại này là đủ nhận diện.
 */
const VIETNAMESE_SPECIFIC_CHAR =
  /[ăâđêôơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉĩịọỏốồổỗộớờởỡợụủũứừửữựỳỷỹỵ]/i;

/** Từ khoá tiếng Việt không dấu thường gặp trong câu hỏi về phòng khám thú y. */
const VIETNAMESE_HINT_TOKENS = new Set([
  'bao',
  'benh',
  'bon',
  'bua',
  'cao',
  'cac',
  'cai',
  'cau',
  'chan',
  'chay',
  'chieu',
  'chi',
  'chon',
  'chua',
  'chup',
  'con',
  'cuu',
  'cua',
  'cun',
  'dai',
  'dau',
  'dich',
  'dieu',
  'dinh',
  'dung',
  'duoc',
  'gan',
  'gia',
  'gio',
  'giun',
  'giup',
  'goi',
  'ghep',
  'hen',
  'het',
  'hinh',
  'ho',
  'hoi',
  'hom',
  'hong',
  'hop',
  'kham',
  'khi',
  'kho',
  'khoa',
  'khoe',
  'khoi',
  'khong',
  'ky',
  'lam',
  'lau',
  'lich',
  'lien',
  'loi',
  'luc',
  'mai',
  'mat',
  'mau',
  'meo',
  'mieng',
  'mong',
  'muon',
  'nao',
  'nau',
  'nam',
  'nen',
  'ngay',
  'ngu',
  'ngua',
  'nguyen',
  'nha',
  'nhan',
  'nhat',
  'nhe',
  'nhiem',
  'nhieu',
  'nho',
  'nhung',
  'nuoc',
  'noi',
  'non',
  'oi',
  'phai',
  'phan',
  'phau',
  'pho',
  'phong',
  'phu',
  'qua',
  'quat',
  'rang',
  'rat',
  'ro',
  'rua',
  'rung',
  'sang',
  'sao',
  'sau',
  'sinh',
  'soat',
  'soc',
  'sot',
  'suc',
  'sung',
  'tai',
  'tam',
  'tao',
  'tay',
  'than',
  'thanh',
  'thang',
  'tho',
  'thu',
  'thuat',
  'thuong',
  'tia',
  'tien',
  'tiem',
  'tieu',
  'tim',
  'tong',
  'tot',
  'toi',
  'tran',
  'tren',
  'tri',
  'trong',
  'truoc',
  'trung',
  'tru',
  'tuan',
  'tuoi',
  'uong',
  'vang',
  'vien',
  'viem',
  'voi',
  'vu',
  'vua',
  'xam',
  'xa',
  'xem',
  'xet',
  'xuyen',
]);

/** Từ khoá tiếng Anh thường gặp trong câu hỏi về thú cưng/phòng khám. */
const ENGLISH_HINT_TOKENS = new Set([
  'address',
  'appetite',
  'are',
  'around',
  'available',
  'best',
  'bleeding',
  'blood',
  'breathing',
  'broken',
  'cat',
  'cats',
  'check',
  'checkup',
  'clinic',
  'clinics',
  'consultation',
  'cost',
  'cough',
  'coughing',
  'dental',
  'deworming',
  'diarrhea',
  'doctor',
  'dog',
  'dogs',
  'ear',
  'eating',
  'email',
  'emergency',
  'eye',
  'fever',
  'find',
  'flea',
  'for',
  'from',
  'good',
  'goodbye',
  'grooming',
  'has',
  'have',
  'hello',
  'help',
  'hey',
  'hi',
  'hospital',
  'hours',
  'how',
  'ill',
  'injury',
  'itching',
  'kitten',
  'located',
  'location',
  'many',
  'medication',
  'medicine',
  'much',
  'my',
  'near',
  'nearby',
  'need',
  'neuter',
  'of',
  'opening',
  'pain',
  'pet',
  'pets',
  'phone',
  'please',
  'poisoning',
  'poop',
  'price',
  'puppies',
  'puppy',
  'rabies',
  'rash',
  'recommend',
  'seizure',
  'service',
  'services',
  'she',
  'should',
  'show',
  'sick',
  'skin',
  'sneezing',
  'spay',
  'stool',
  'suggest',
  'surgery',
  'teeth',
  'tell',
  'thank',
  'thanks',
  'they',
  'throwing',
  'tick',
  'tooth',
  'treatment',
  'unconscious',
  'urine',
  'vaccination',
  'vaccine',
  'vet',
  'veterinary',
  'visit',
  'vomiting',
  'want',
  'we',
  'what',
  'where',
  'which',
  'with',
  'wound',
  'yes',
  'you',
]);

export function normalizeChatLanguage(value: unknown): ChatLanguage | null {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();

  if (normalized === 'vi' || normalized === 'en') {
    return normalized;
  }

  return null;
}

export function getChatLanguage(value: unknown): ChatLanguage {
  return normalizeChatLanguage(value) ?? DEFAULT_CHAT_LANGUAGE;
}

export function localizeChatText(
  language: ChatLanguage | null | undefined,
  vietnamese: string,
  english: string,
): string {
  return normalizeChatLanguage(language) === 'en' ? english : vietnamese;
}

/**
 * Nhận diện ngôn ngữ của tin nhắn người dùng (vi/en). Trả `null` khi không đủ
 * tín hiệu để quyết định, để caller dùng locale client gửi lên làm fallback.
 */
export function detectChatLanguage(message: string): ChatLanguage | null {
  if (VIETNAMESE_SPECIFIC_CHAR.test(message)) {
    return 'vi';
  }

  const tokens = normalizeText(message).split(' ').filter(Boolean);

  if (tokens.length === 0) {
    return null;
  }

  let vietnameseScore = 0;
  let englishScore = 0;

  for (const token of tokens) {
    if (VIETNAMESE_HINT_TOKENS.has(token)) {
      vietnameseScore += 1;
    }

    if (ENGLISH_HINT_TOKENS.has(token)) {
      englishScore += 1;
    }
  }

  if (vietnameseScore === englishScore) {
    return null;
  }

  return vietnameseScore > englishScore ? 'vi' : 'en';
}

/**
 * Chọn ngôn ngữ cho kết quả tool: ưu tiên ngôn ngữ của chính tin nhắn người
 * dùng (kể cả khi UI đang ở locale khác), sau đó mới tới locale client, cuối
 * cùng mặc định tiếng Việt.
 */
export function resolveChatLanguage(
  message: string,
  preferredLocale?: string | null,
): ChatLanguage {
  return (
    detectChatLanguage(message) ??
    normalizeChatLanguage(preferredLocale) ??
    DEFAULT_CHAT_LANGUAGE
  );
}
