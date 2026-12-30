import { describe, expect, it } from 'vitest';
import {
  canEditMessage,
  checkChatContent,
  checkSlidingWindowRateLimit,
  sanitizeChatText,
  validateMediaUploadMeta,
} from '../index';

describe('community safety & moderation helpers', () => {
  it('enforces 15-minute edit window strictly for message author', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    expect(canEditMessage('2026-12-30T09:50:00Z', true, now)).toBe(true);
    expect(canEditMessage('2026-12-30T09:44:00Z', true, now)).toBe(false);
    expect(canEditMessage('2026-12-30T09:59:00Z', false, now)).toBe(false);
  });

  it('enforces sliding-window rate limits cleanly', () => {
    const now = 100_000;
    const allowed = checkSlidingWindowRateLimit([90_000, 95_000], 3, 30_000, now);
    expect(allowed.allowed).toBe(true);

    const blocked = checkSlidingWindowRateLimit([80_000, 90_000, 95_000], 3, 30_000, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(10);
  });

  it('sanitizes control characters, masks profanity, and flags spam', () => {
    expect(sanitizeChatText('Hello\u0000 World\r\nNext')).toBe('Hello World\nNext');
    const res = checkChatContent('https://a.test https://b.test https://c.test https://d.test damn');
    expect(res.flaggedProfanity).toBe(true);
    expect(res.flaggedSpam).toBe(true);
    expect(res.cleanedText).toContain('****');
  });

  it('validates audio/PDF media ingestion and mandatory licensing metadata', () => {
    expect(
      validateMediaUploadMeta({
        kind: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2_000_000,
        licenseType: 'public_domain',
        attribution: 'Project Gutenberg / Public Domain',
      }).valid
    ).toBe(true);

    const bad = validateMediaUploadMeta({
      kind: 'pdf',
      mimeType: 'application/x-msdownload',
      sizeBytes: 60 * 1024 * 1024,
      licenseType: '',
      attribution: 'x',
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBe(4);
  });
});
