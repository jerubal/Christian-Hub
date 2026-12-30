import { describe, expect, it } from 'vitest';
import {
  buildBatchedPrayerNotification,
  getLocalHHMM,
  isInQuietHours,
  shouldDispatchDailyReminder,
} from '../scheduler.js';

describe('housekeeping scheduler & notification batching', () => {
  it('handles overnight and daytime quiet-hour windows accurately', () => {
    expect(isInQuietHours('23:15', '22:00', '06:30')).toBe(true);
    expect(isInQuietHours('05:00', '22:00', '06:30')).toBe(true);
    expect(isInQuietHours('07:00', '22:00', '06:30')).toBe(false);
    expect(isInQuietHours('14:00', '13:00', '15:00')).toBe(true);
  });

  it('dispatches timezone-aware daily reminders respecting quiet hours', () => {
    // 04:05 UTC = 07:05 in Africa/Addis_Ababa (UTC+3)
    const now = new Date('2026-12-30T04:05:00Z');
    expect(getLocalHHMM(now, 'Africa/Addis_Ababa')).toBe('07:05');

    expect(
      shouldDispatchDailyReminder({
        timeZone: 'Africa/Addis_Ababa',
        reminderHHMM: '07:00',
        quietStart: '22:00',
        quietEnd: '06:30',
        now,
      })
    ).toBe(true);

    // Blocked if quiet hours extend to 07:30
    expect(
      shouldDispatchDailyReminder({
        timeZone: 'Africa/Addis_Ababa',
        reminderHHMM: '07:00',
        quietStart: '22:00',
        quietEnd: '07:30',
        now,
      })
    ).toBe(false);
  });

  it('builds PII-free batched prayer notifications', () => {
    expect(buildBatchedPrayerNotification(1).body).toContain('1 believer');
    expect(buildBatchedPrayerNotification(5).body).toContain('5 believers');
  });
});
