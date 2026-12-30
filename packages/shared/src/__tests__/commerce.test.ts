import { describe, expect, it } from 'vitest';
import {
  SIGNED_PDF_TTL_SEC,
  canAccessFullBook,
  formatPrice,
  isSignedUrlExpiringSoon,
} from '../index';

describe('Phase 3 commerce helpers', () => {
  it('enforces 15-minute signed PDF TTL constant and formats prices cleanly', () => {
    expect(SIGNED_PDF_TTL_SEC).toBe(900);
    expect(formatPrice(0, 'USD')).toBe('Free');
    expect(formatPrice(900, 'USD')).toBe('$9.00');
    expect(formatPrice(45000, 'ETB')).toContain('450.00');
  });

  it('detects expiring signed URLs with refresh skew buffer', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    expect(isSignedUrlExpiringSoon('2026-12-30T10:10:00Z', 60, now)).toBe(false);
    expect(isSignedUrlExpiringSoon('2026-12-30T10:00:45Z', 60, now)).toBe(true);
    expect(isSignedUrlExpiringSoon(null, 60, now)).toBe(true);
  });

  it('checks full book access via free flag or active entitlement set', () => {
    const ent = new Set(['paid-1']);
    expect(canAccessFullBook(true, ent, 'free-1')).toBe(true);
    expect(canAccessFullBook(false, ent, 'paid-1')).toBe(true);
    expect(canAccessFullBook(false, ent, 'paid-2')).toBe(false);
  });
});
