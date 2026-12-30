import { describe, expect, it } from 'vitest';
import {
  MAX_PAID_CHAT_QUOTE_CHARS,
  computeNextStreak,
  extractMentions,
  formatBytes,
  formatDateInTimezone,
  isValidPinCode,
  normalizeChatCardPayload,
} from '../index';

describe('Phase 2 helpers', () => {
  it('computes timezone-aware calendar dates and streaks with optional grace freeze', () => {
    // 2026-12-30T22:30Z is already 2026-12-31 in Africa/Addis_Ababa (UTC+3)
    const lateUtc = new Date('2026-12-30T22:30:00Z');
    expect(formatDateInTimezone(lateUtc, 'UTC')).toBe('2026-12-30');
    expect(formatDateInTimezone(lateUtc, 'Africa/Addis_Ababa')).toBe('2026-12-31');

    expect(
      computeNextStreak({ previousStreak: 4, lastCompletedDate: '2026-12-29', todayLocalDate: '2026-12-30' })
    ).toEqual({ streak: 5, usedGrace: false });

    expect(
      computeNextStreak({ previousStreak: 4, lastCompletedDate: '2026-12-30', todayLocalDate: '2026-12-30' })
    ).toEqual({ streak: 4, usedGrace: false });

    expect(
      computeNextStreak({ previousStreak: 4, lastCompletedDate: '2026-12-28', todayLocalDate: '2026-12-30', allowGraceFreeze: true })
    ).toEqual({ streak: 5, usedGrace: true });

    expect(
      computeNextStreak({ previousStreak: 4, lastCompletedDate: '2026-12-28', todayLocalDate: '2026-12-30', allowGraceFreeze: false })
    ).toEqual({ streak: 1, usedGrace: false });
  });

  it('extracts deduplicated @mentions cleanly', () => {
    expect(extractMentions('Praying with @Hannah and @daniel_7 and @Hannah!')).toEqual([
      'hannah',
      'daniel_7',
    ]);
  });

  it('caps paid PDF chat card excerpts at 500 chars and rejects external target URLs', () => {
    const longQuote = 'Faith '.repeat(120);
    const paid = normalizeChatCardPayload('book_quote', {
      title: 'Sample Paid Book',
      excerpt: longQuote,
      target_url: '/library/book-1?page=12',
      is_paid_book: true,
    });
    expect(paid.valid).toBe(true);
    expect(paid.normalized.truncated).toBe(true);
    expect((paid.normalized.excerpt ?? '').length).toBeLessThanOrEqual(MAX_PAID_CHAT_QUOTE_CHARS);

    const bad = normalizeChatCardPayload('youtube_video', {
      title: 'External',
      target_url: 'https://evil.example/phish',
    });
    expect(bad.valid).toBe(false);
    const protoRel = normalizeChatCardPayload('youtube_video', {
      title: 'ProtoRel',
      target_url: '//evil.example',
    });
    expect(protoRel.valid).toBe(false);
  });

  it('validates 4-6 digit local PIN codes and formats byte sizes', () => {
    expect(isValidPinCode('1234')).toBe(true);
    expect(isValidPinCode('123456')).toBe(true);
    expect(isValidPinCode('123')).toBe(false);
    expect(isValidPinCode('12ab')).toBe(false);
    expect(formatBytes(2_621_440)).toBe('2.5 MB');
  });
});
