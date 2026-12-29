import {
  citiesMatch,
  expandCityAliases,
  findCityInText,
} from './city.util.js';

describe('city util', () => {
  it('matches cities regardless of diacritics and common aliases', () => {
    expect(citiesMatch('Ho Chi Minh City', 'Hồ Chí Minh')).toBe(true);
    expect(citiesMatch('Ho Chi Minh City', 'TP.HCM')).toBe(true);
    expect(citiesMatch('Ho Chi Minh City', 'Sài Gòn')).toBe(true);
    expect(citiesMatch('Ha Noi', 'Hà Nội')).toBe(true);
    expect(citiesMatch('Da Nang', 'Đà Nẵng')).toBe(true);
  });

  it('does not match different cities or missing values', () => {
    expect(citiesMatch('Ho Chi Minh City', 'Hà Nội')).toBe(false);
    expect(citiesMatch(null, 'Hà Nội')).toBe(false);
    expect(citiesMatch('Ho Chi Minh City', '')).toBe(false);
  });

  it('expands aliases for a city', () => {
    expect(expandCityAliases('TP.HCM')).toEqual(
      expect.arrayContaining(['tp hcm', 'ho chi minh', 'ho chi minh city', 'sai gon']),
    );
    expect(expandCityAliases('Pleiku')).toEqual(['pleiku']);
    expect(expandCityAliases('  ')).toEqual([]);
  });

  it('finds the city mentioned in a sentence', () => {
    expect(findCityInText('Tìm phòng khám ở TP.HCM')).toBe('Ho Chi Minh City');
    expect(findCityInText('phòng khám ở Hà Nội')).toBe('Ha Noi');
    expect(findCityInText('tìm phòng khám thú y')).toBeNull();
  });
});
