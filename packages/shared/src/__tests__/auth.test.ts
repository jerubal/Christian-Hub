import { describe, expect, it } from 'vitest';
import {
  DELETION_CONFIRMATION_PHRASE,
  hasAnyRole,
  hasMinRole,
  isValidDeletionConfirmation,
  isValidDisplayName,
  isValidEmail,
  isValidIanaTimezone,
  isValidTimeHHMM,
  validatePassword,
} from '../index';

describe('auth validation helpers', () => {
  it('enforces OWASP baseline password rules and strength scoring', () => {
    expect(validatePassword('short').valid).toBe(false);
    expect(validatePassword('password123').valid).toBe(false);
    expect(validatePassword('aaaaaaaa').valid).toBe(false);
    expect(validatePassword('        ').valid).toBe(false);

    const fair = validatePassword('Grace2026');
    expect(fair.valid).toBe(true);
    expect(fair.strength).toBe('fair');

    const strong = validatePassword('Grace&Peace!2026');
    expect(strong.valid).toBe(true);
    expect(strong.strength).toBe('strong');
  });

  it('validates email, display name, timezone, reminder time, and delete phrase', () => {
    expect(isValidEmail('member@example.org')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidDisplayName('Hannah')).toBe(true);
    expect(isValidDisplayName('   ')).toBe(false);
    expect(isValidDisplayName('a'.repeat(81))).toBe(false);

    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('Africa/Addis_Ababa')).toBe(true);
    expect(isValidIanaTimezone('Mars/Olympus_Mons')).toBe(false);

    expect(isValidTimeHHMM('07:30')).toBe(true);
    expect(isValidTimeHHMM('25:00')).toBe(false);

    expect(isValidDeletionConfirmation(DELETION_CONFIRMATION_PHRASE)).toBe(true);
    expect(isValidDeletionConfirmation('delete')).toBe(false);
  });

  it('checks RBAC role hierarchy cleanly', () => {
    expect(hasMinRole('admin', 'moderator')).toBe(true);
    expect(hasMinRole('moderator', 'member')).toBe(true);
    expect(hasMinRole('member', 'moderator')).toBe(false);
    expect(hasMinRole('guest', 'member')).toBe(false);
    expect(hasAnyRole('moderator', ['moderator', 'admin'])).toBe(true);
    expect(hasAnyRole('member', ['moderator', 'admin'])).toBe(false);
  });
});
