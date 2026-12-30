import { MAX_PAID_CHAT_QUOTE_CHARS, truncateExcerpt } from './quotes';
import type { ChatCardType } from './types';

// ----------------------------------------------------------------------------
// 1. Reading Plans & Timezone-Aware Streaks (FR-BIB-06)
// ----------------------------------------------------------------------------
export interface ReadingPlanDayDef {
  day: number;
  title: string;
  osis_ranges: string[];
}

export interface ReadingPlanDef {
  id: string;
  title: string;
  description: string;
  duration_days: number;
  days: ReadingPlanDayDef[];
}

export const CURATED_READING_PLANS: readonly ReadingPlanDef[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    title: 'Psalms of Comfort (7 Days)',
    description: 'Anchor your week in timeless Psalms of trust, rest, and renewal.',
    duration_days: 7,
    days: [
      { day: 1, title: 'Blessed Is the One', osis_ranges: ['PSA.1.1-6'] },
      { day: 2, title: 'The Lord Is My Shepherd', osis_ranges: ['PSA.23.1-6'] },
      { day: 3, title: 'The Lord Is My Light', osis_ranges: ['PSA.27.1-4'] },
      { day: 4, title: 'Our Refuge and Strength', osis_ranges: ['PSA.46.1-7'] },
      { day: 5, title: 'Under His Wings', osis_ranges: ['PSA.91.1-8'] },
      { day: 6, title: 'Enter With Thanksgiving', osis_ranges: ['PSA.100.1-5'] },
      { day: 7, title: 'My Help Comes From Yahweh', osis_ranges: ['PSA.121.1-8'] },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    title: 'Foundations of Faith (7 Days)',
    description: 'Key New Testament passages on grace, prayer, and peace.',
    duration_days: 7,
    days: [
      { day: 1, title: 'The Word Became Flesh', osis_ranges: ['JHN.1.1-14'] },
      { day: 2, title: 'For God So Loved', osis_ranges: ['JHN.3.16-21'] },
      { day: 3, title: 'The Beatitudes', osis_ranges: ['MAT.5.1-12'] },
      { day: 4, title: 'More Than Conquerors', osis_ranges: ['ROM.8.28-39'] },
      { day: 5, title: 'The Way of Love', osis_ranges: ['1CO.13.1-13'] },
      { day: 6, title: 'Peace That Guards', osis_ranges: ['PHP.4.4-9'] },
      { day: 7, title: 'Fixing Our Eyes on Jesus', osis_ranges: ['HEB.12.1-3'] },
    ],
  },
];

/**
 * Formats a Date as YYYY-MM-DD evaluated inside the user's IANA timezone.
 */
export function formatDateInTimezone(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function calendarDaysBetween(fromYYYYMMDD: string, toYYYYMMDD: string): number {
  const from = Date.parse(`${fromYYYYMMDD}T00:00:00Z`);
  const to = Date.parse(`${toYYYYMMDD}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.POSITIVE_INFINITY;
  return Math.round((to - from) / 86_400_000);
}

/**
 * Updates streak count strictly using local calendar dates (FR-BIB-06):
 * - Same day repeat: streak unchanged
 * - Consecutive day (diff == 1): streak + 1
 * - Optional 1-day grace freeze (diff == 2 && allowGraceFreeze): streak + 1
 * - Missed beyond window: reset to 1
 */
export function computeNextStreak(input: {
  previousStreak: number;
  lastCompletedDate: string | null;
  todayLocalDate: string;
  allowGraceFreeze?: boolean;
}): { streak: number; usedGrace: boolean } {
  if (!input.lastCompletedDate) {
    return { streak: 1, usedGrace: false };
  }
  const diff = calendarDaysBetween(input.lastCompletedDate, input.todayLocalDate);
  if (diff <= 0) {
    return { streak: Math.max(1, input.previousStreak), usedGrace: false };
  }
  if (diff === 1) {
    return { streak: Math.max(0, input.previousStreak) + 1, usedGrace: false };
  }
  if (diff === 2 && input.allowGraceFreeze) {
    return { streak: Math.max(0, input.previousStreak) + 1, usedGrace: true };
  }
  return { streak: 1, usedGrace: false };
}

// ----------------------------------------------------------------------------
// 2. Chat Mentions & Interactive Preview Cards (FR-CHT-06, FR-INT-03)
// ----------------------------------------------------------------------------
export function extractMentions(body: string): string[] {
  const matches = body.match(/@([A-Za-z0-9_.-]{2,32})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export interface ChatCardPayload {
  title: string;
  subtitle?: string;
  excerpt?: string;
  target_url: string;
  is_paid_book?: boolean;
  truncated?: boolean;
}

export function normalizeChatCardPayload(
  cardType: ChatCardType,
  payload: ChatCardPayload
): { valid: boolean; normalized: ChatCardPayload; error?: string } {
  if (!payload.target_url.startsWith('/') || payload.target_url.startsWith('//')) {
    return {
      valid: false,
      normalized: payload,
      error: 'Card target URL must be a safe internal relative route.',
    };
  }
  const cleanTitle = payload.title.trim().slice(0, 140);
  if (!cleanTitle) {
    return { valid: false, normalized: payload, error: 'Card title is required.' };
  }

  let excerpt = payload.excerpt?.trim();
  let truncated = false;
  if (cardType === 'book_quote' && payload.is_paid_book && excerpt) {
    const cap = truncateExcerpt(excerpt, MAX_PAID_CHAT_QUOTE_CHARS);
    excerpt = cap.text;
    truncated = cap.truncated;
  } else if (excerpt) {
    const cap = truncateExcerpt(excerpt, 1000);
    excerpt = cap.text;
    truncated = cap.truncated;
  }

  return {
    valid: true,
    normalized: {
      title: cleanTitle,
      subtitle: payload.subtitle?.trim().slice(0, 120),
      excerpt,
      target_url: payload.target_url,
      is_paid_book: Boolean(payload.is_paid_book),
      truncated,
    },
  };
}

// ----------------------------------------------------------------------------
// 3. Notifications & Preferences (FR-NTF-01..03)
// ----------------------------------------------------------------------------
export type NotificationCategory =
  | 'daily_reminder'
  | 'prayer_updates'
  | 'mentions'
  | 'group_invites'
  | 'moderation';

export interface NotificationPrefs {
  in_app: Record<NotificationCategory, boolean>;
  push: Record<NotificationCategory, boolean>;
  email_daily_reminder: boolean;
  quiet_hours_start: string; // HH:MM
  quiet_hours_end: string;   // HH:MM
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  in_app: {
    daily_reminder: true,
    prayer_updates: true,
    mentions: true,
    group_invites: true,
    moderation: true,
  },
  push: {
    daily_reminder: false,
    prayer_updates: false,
    mentions: false,
    group_invites: false,
    moderation: false,
  },
  email_daily_reminder: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '06:30',
};

export interface NotificationItem {
  id: string;
  type: NotificationCategory;
  title: string;
  body: string;
  target_url?: string;
  read_at: string | null;
  created_at: string;
}

export function isValidPinCode(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${Math.floor(bytes)} B`;
}
