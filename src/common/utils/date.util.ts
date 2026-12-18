// Calendar day (YYYY-MM-DD) in the app timezone (TZ), not UTC: toISOString() would give
// yesterday's date between 00:00 and 07:00 in Asia/Ho_Chi_Minh. en-CA formats as YYYY-MM-DD.
export function todayInAppTimezone(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TZ || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// Fails at startup on a TZ that Intl rejects, instead of a 500 on every date check.
export function assertValidAppTimezone(): void {
  try {
    todayInAppTimezone();
  } catch {
    throw new Error(
      `Invalid TZ "${process.env.TZ}": use an IANA time zone such as Asia/Ho_Chi_Minh.`,
    );
  }
}
