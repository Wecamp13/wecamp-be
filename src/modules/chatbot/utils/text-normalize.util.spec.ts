import {
  estimateTokens,
  includesNormalizedPhrase,
  normalizeText,
} from './text-normalize.util.js';

describe('normalizeText', () => {
  it('lowercases and strips Vietnamese diacritics', () => {
    expect(normalizeText('Phòng khám Thú Y')).toBe('phong kham thu y');
    expect(normalizeText('Mèo bị nôn và tiêu chảy')).toBe(
      'meo bi non va tieu chay',
    );
  });

  it('converts đ/Đ to d and removes punctuation', () => {
    expect(normalizeText('Đường ruột, khó thở!')).toBe('duong ruot kho tho');
    expect(normalizeText('TP.HCM')).toBe('tp hcm');
    expect(normalizeText('General Check-up')).toBe('general check up');
  });

  it('collapses whitespace and handles empty input', () => {
    expect(normalizeText('  nhiều   khoảng\ttrắng  ')).toBe('nhieu khoang trang');
    expect(normalizeText('')).toBe('');
    expect(normalizeText('   ')).toBe('');
  });
});

describe('includesNormalizedPhrase', () => {
  const text = normalizeText('Mèo nhà mình bị nôn 2 ngày, đi tiêu chảy');

  it('matches whole-word phrases regardless of diacritics', () => {
    expect(includesNormalizedPhrase(text, 'nôn')).toBe(true);
    expect(includesNormalizedPhrase(text, 'tiêu chảy')).toBe(true);
    expect(includesNormalizedPhrase(text, 'meo nha minh bi non')).toBe(true);
  });

  it('does not match a substring inside another word', () => {
    const normalized = normalizeText('cho ăn nhiều');
    expect(includesNormalizedPhrase(normalized, 'ho')).toBe(false);
    expect(includesNormalizedPhrase(normalized, 'non')).toBe(false);
  });

  it('returns false for empty phrase', () => {
    expect(includesNormalizedPhrase(text, '   ')).toBe(false);
  });
});

describe('estimateTokens', () => {
  it('estimates roughly 3 characters per token', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abc')).toBe(1);
    expect(estimateTokens('abcdef')).toBe(2);
  });
});
