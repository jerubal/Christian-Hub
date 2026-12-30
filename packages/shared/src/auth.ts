import type { UserRole } from './types';

export const CURRENT_TERMS_VERSION = '1.0';
export const DELETION_CONFIRMATION_PHRASE = 'DELETE';

export const DEVOTIONAL_TOPICS = [
  'Prayer',
  'Faith',
  'Anxiety & Peace',
  'Bible Study',
  'Worship',
  'Family & Relationships',
  'Leadership & Service',
  'Youth & Campus',
] as const;

export const ROLE_RANK: Readonly<Record<UserRole, number>> = {
  guest: 0,
  member: 1,
  moderator: 2,
  admin: 3,
};

export function hasAnyRole(userRole: UserRole, allowed: readonly UserRole[]): boolean {
  return allowed.includes(userRole);
}

export function hasMinRole(userRole: UserRole, minimum: UserRole): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minimum];
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'letmein123',
  'admin123',
  'iloveyou',
]);

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  strength: 'weak' | 'fair' | 'strong';
}

/**
 * OWASP-aligned baseline password validator (FR-AUTH-01):
 * - Minimum 8 characters (prefer 12+ for strong)
 * - Not whitespace-only, repeating single char, or top common password
 */
export function validatePassword(password: string): PasswordValidationResult {
  const errors: string[] = [];
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (password.length > 128) {
    errors.push('Password must be 128 characters or fewer.');
  }
  if (password.trim().length === 0) {
    errors.push('Password cannot be blank spaces.');
  }
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    errors.push('Please choose a less common password.');
  }
  if (/^(.)\1+$/.test(password) && password.length > 0) {
    errors.push('Password cannot repeat a single character.');
  }

  let score = 0;
  if (password.length >= 12) score += 2;
  else if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  const strength = errors.length > 0 || score <= 2 ? 'weak' : score === 3 ? 'fair' : 'strong';
  return { valid: errors.length === 0, errors, strength };
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidDisplayName(name: string): boolean {
  const len = name.trim().length;
  return len >= 1 && len <= 80;
}

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function isValidTimeHHMM(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function isValidDeletionConfirmation(input: string): boolean {
  return input.trim() === DELETION_CONFIRMATION_PHRASE;
}

export interface UserProfileRecord {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  terms_version: string | null;
  terms_accepted_at: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface UserPreferencesRecord {
  user_id: string;
  default_translation: string;
  preferred_topics: string[];
  timezone: string;
  daily_reminder_time: string | null;
  locale: string;
  notification_settings: Record<string, unknown>;
}
