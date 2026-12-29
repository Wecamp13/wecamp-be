import {
  RECOMMENDATION_STOPWORDS,
  textMatchesQuery,
} from './description-match.util.js';

describe('textMatchesQuery', () => {
  it('matches normalized phrases without accents or case', () => {
    expect(textMatchesQuery('tiêm phòng', 'Dịch vụ tiêm phòng dại')).toBe(
      true,
    );
    expect(textMatchesQuery('VACCINATION', 'Routine vaccination')).toBe(true);
  });

  it('matches meaningful tokens when the full phrase is not present', () => {
    expect(
      textMatchesQuery('mèo bị nôn', 'Điều trị tiêu hóa và nôn mửa'),
    ).toBe(true);
    expect(textMatchesQuery('vomiting', 'Treatment for vomiting and diarrhea')).toBe(
      true,
    );
  });

  it('accepts simple English plural prefixes for tokens of at least 4 chars', () => {
    expect(textMatchesQuery('vaccination', 'Routine vaccinations')).toBe(true);
    expect(textMatchesQuery('ho', 'Routine health check')).toBe(false);
  });

  it('ignores generic intent/species words with recommendation stopwords', () => {
    expect(
      textMatchesQuery(
        'mèo nhà mình bị nôn nhiều, tìm phòng khám ở TP.HCM',
        'Full-service companion animal clinic offering wellness exams',
        RECOMMENDATION_STOPWORDS,
      ),
    ).toBe(false);
    expect(
      textMatchesQuery(
        'mèo nhà mình bị nôn nhiều, tìm phòng khám ở TP.HCM',
        'Điều trị nôn và tiêu chảy',
        RECOMMENDATION_STOPWORDS,
      ),
    ).toBe(true);
  });

  it('returns false for blank query, blank target or unrelated text', () => {
    expect(textMatchesQuery('   ', 'Vaccination')).toBe(false);
    expect(textMatchesQuery('vaccination', null)).toBe(false);
    expect(textMatchesQuery('vaccination', 'Grooming')).toBe(false);
  });
});
