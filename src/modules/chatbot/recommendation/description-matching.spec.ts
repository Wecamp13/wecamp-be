import {
  detectEmergencyTerms,
  isGeneralExamService,
  normalizeSymptomList,
} from './description-matching.js';

describe('description matching helpers', () => {
  it('detects emergency terms without accents', () => {
    expect(detectEmergencyTerms('Mèo bị co giật và khó thở')).toEqual([
      'co giat',
      'kho tho',
    ]);
    expect(detectEmergencyTerms('Bé khỏe bình thường')).toEqual([]);
  });

  it('detects general exam services from name or description', () => {
    expect(isGeneralExamService('General Check-up')).toBe(true);
    expect(isGeneralExamService('Wellness check', 'Routine health check')).toBe(
      true,
    );
    expect(isGeneralExamService('Khám sức khỏe định kỳ')).toBe(true);
    expect(isGeneralExamService('Vaccination', 'Routine vaccination')).toBe(
      false,
    );
    expect(isGeneralExamService('Dental cleaning', 'Scaling and polishing')).toBe(
      false,
    );
  });

  it('normalizes symptom lists by trimming, removing blanks and deduping', () => {
    expect(
      normalizeSymptomList([' nôn ', 'NÔN', '', 'bỏ ăn', 'bỏ ăn']),
    ).toEqual(['nôn', 'bỏ ăn']);
  });
});
