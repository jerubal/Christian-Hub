function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return (h ?? 0) * 60 + (m ?? 0);
}

export function getLocalHHMM(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${h === '24' ? '00' : h}:${m}`;
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/**
 * Correctly handles both daytime ranges (09:00-17:00) and overnight ranges (22:00-06:30).
 */
export function isInQuietHours(localHHMM: string, quietStart: string, quietEnd: string): boolean {
  const nowMin = toMinutes(localHHMM);
  const startMin = toMinutes(quietStart);
  const endMin = toMinutes(quietEnd);
  if (nowMin < 0 || startMin < 0 || endMin < 0 || startMin === endMin) return false;
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  return nowMin >= startMin || nowMin < endMin;
}

export function shouldDispatchDailyReminder(input: {
  timeZone: string;
  reminderHHMM: string | null;
  quietStart: string;
  quietEnd: string;
  windowMinutes?: number;
  now?: Date;
}): boolean {
  if (!input.reminderHHMM) return false;
  const now = input.now ?? new Date();
  const localHHMM = getLocalHHMM(now, input.timeZone);
  if (isInQuietHours(localHHMM, input.quietStart, input.quietEnd)) return false;

  const nowMin = toMinutes(localHHMM);
  const targetMin = toMinutes(input.reminderHHMM);
  const window = input.windowMinutes ?? 15;
  if (nowMin < 0 || targetMin < 0) return false;

  const diff = Math.abs(nowMin - targetMin);
  const wrapDiff = Math.min(diff, 1440 - diff);
  return wrapDiff < window;
}

/**
 * Builds PII-free batched notification payload for "I Prayed" activity (FR-NTF-02).
 */
export function buildBatchedPrayerNotification(prayerCount: number): {
  type: 'prayer_updates';
  title: string;
  body: string;
  target_url: string;
} {
  const safeCount = Math.max(1, Math.floor(prayerCount));
  return {
    type: 'prayer_updates',
    title: 'Community Prayer Update',
    body:
      safeCount === 1
        ? '1 believer prayed for your prayer request.'
        : `${safeCount} believers prayed for your prayer request.`,
    target_url: '/community',
  };
}
