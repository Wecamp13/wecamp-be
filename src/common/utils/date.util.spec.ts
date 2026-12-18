import { assertValidAppTimezone, todayInAppTimezone } from './date.util.js';

describe('date util', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the calendar day in TZ rather than in UTC', () => {
    vi.stubEnv('TZ', 'Asia/Ho_Chi_Minh');
    // 18:30 UTC on 18 Dec is already 01:30 on 19 Dec in Ho Chi Minh City.
    expect(todayInAppTimezone(new Date('2026-12-18T18:30:00Z'))).toBe(
      '2026-12-19',
    );
  });

  it('accepts a valid TZ at startup', () => {
    vi.stubEnv('TZ', 'Asia/Ho_Chi_Minh');
    expect(() => assertValidAppTimezone()).not.toThrow();
  });

  it('rejects a malformed TZ at startup with a clear message', () => {
    vi.stubEnv('TZ', 'Not/A_Zone');
    expect(() => assertValidAppTimezone()).toThrow('Invalid TZ "Not/A_Zone"');
  });
});
