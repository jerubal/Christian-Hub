import { MAX_CHAT_MESSAGE_CHARS } from './quotes';
import type { LicenseType } from './types';

export const REPORT_REASONS = [
  'spam',
  'harassment',
  'inappropriate',
  'false_info',
  'other',
] as const;
export type ReportReasonCode = (typeof REPORT_REASONS)[number];

export const EDIT_WINDOW_MS = 15 * 60 * 1000;

export const RATE_LIMITS = {
  standardMsgs: 10,
  standardWindowMs: 30_000,
  anonPrayers: 3,
  anonWindowMs: 600_000,
} as const;

export function canEditMessage(
  createdAtIso: string,
  isMine: boolean,
  nowMs = Date.now()
): boolean {
  if (!isMine) return false;
  const created = Date.parse(createdAtIso);
  if (!Number.isFinite(created)) return false;
  const age = nowMs - created;
  return age >= 0 && age <= EDIT_WINDOW_MS;
}

export function checkSlidingWindowRateLimit(
  recentTimestamps: readonly number[],
  maxCount: number,
  windowMs: number,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSec: number; pruned: number[] } {
  const cutoff = nowMs - windowMs;
  const pruned = recentTimestamps.filter((ts) => ts > cutoff).sort((a, b) => a - b);
  if (pruned.length >= maxCount) {
    const oldest = pruned[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    return { allowed: false, retryAfterSec, pruned };
  }
  return { allowed: true, retryAfterSec: 0, pruned };
}

export function sanitizeChatText(raw: string): string {
  // Strip non-printable ASCII control chars except newline and tab
  const cleaned = Array.from(raw.replace(/\r\n/g, '\n'))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 9 || code === 10 || (code >= 32 && code !== 127);
    })
    .join('')
    .trim();
  return cleaned.slice(0, MAX_CHAT_MESSAGE_CHARS);
}

const DEFAULT_PROFANITY_TERMS = ['damn', 'hell', 'bastard', 'shit', 'fuck', 'bitch'] as const;

export interface ModerationCheckResult {
  cleanedText: string;
  flaggedProfanity: boolean;
  flaggedSpam: boolean;
  reasons: string[];
}

export function checkChatContent(
  rawBody: string,
  options: { maskProfanity?: boolean; maxUrls?: number } = {}
): ModerationCheckResult {
  const cleaned = sanitizeChatText(rawBody);
  const reasons: string[] = [];
  let flaggedProfanity = false;
  let masked = cleaned;

  for (const term of DEFAULT_PROFANITY_TERMS) {
    const re = new RegExp(`\\b${term}\\b`, 'gi');
    if (re.test(masked)) {
      flaggedProfanity = true;
      if (options.maskProfanity !== false) {
        masked = masked.replace(re, '*'.repeat(term.length));
      }
    }
  }
  if (flaggedProfanity) reasons.push('Profanity filtered');

  const urlCount = (cleaned.match(/https?:\/\/\S+/gi) ?? []).length;
  const maxUrls = options.maxUrls ?? 3;
  const repeatedChars = /(.)\1{11,}/.test(cleaned);
  const flaggedSpam = urlCount > maxUrls || repeatedChars;
  if (urlCount > maxUrls) reasons.push(`Too many links (max ${maxUrls})`);
  if (repeatedChars) reasons.push('Repeated character spam detected');

  return {
    cleanedText: masked,
    flaggedProfanity,
    flaggedSpam,
    reasons,
  };
}

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/x-m4a',
  'audio/ogg',
]);

export const ALLOWED_PDF_MIMES = new Set(['application/pdf']);

export const MAX_MEDIA_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MiB

export function validateMediaUploadMeta(input: {
  kind: 'audio' | 'pdf';
  mimeType: string;
  sizeBytes: number;
  licenseType: LicenseType | '';
  attribution: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const mime = input.mimeType.trim().toLowerCase();
  const allowed = input.kind === 'audio' ? ALLOWED_AUDIO_MIMES : ALLOWED_PDF_MIMES;
  if (!allowed.has(mime)) {
    errors.push(`Unsupported ${input.kind} MIME type: ${input.mimeType || 'empty'}`);
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    errors.push('File size must be greater than zero.');
  } else if (input.sizeBytes > MAX_MEDIA_UPLOAD_BYTES) {
    errors.push('File exceeds the 50 MiB upload limit.');
  }
  if (!input.licenseType) {
    errors.push('Rights/licensing classification is required before publishing.');
  }
  if (input.attribution.trim().length < 3) {
    errors.push('Publisher/source attribution is required (min 3 characters).');
  }
  return { valid: errors.length === 0, errors };
}

export interface BookTocEntry {
  title: string;
  page: number;
}

export interface BookSummary {
  id: string;
  title: string;
  author: string;
  category: string;
  language: string;
  description: string;
  page_count: number;
  has_text_layer: boolean;
  is_free: boolean;
  price_cents: number;
  currency: string;
  pdf_url: string | null;
  sample_pages?: string[];
  publish_year?: string | null;
  cover_url?: string | null;
  cover_theme?: 'slate' | 'midnight' | 'forest' | 'sepia' | 'burgundy' | 'steel';
  attribution?: string;
  license_type?: 'public_domain' | 'creative_commons' | 'publisher_licensed';
  file_size_bytes?: number | null;
  toc?: BookTocEntry[];
  topics?: string[];
  related_bible_books?: string[];
  is_published?: boolean;
  featured_quote?: string;
  featured_scripture?: string;
  why_read_this?: string;
  openlibrary_key?: string | null;
  edition_count?: number | null;
  publisher?: string | null;
  isbn?: string | null;
  rating_average?: number | null;
  rating_count?: number | null;
  ebook_access?: string | null;
  ia_id?: string | null;
  all_authors?: string[];
  source_kind?: 'builtin' | 'supabase' | 'openlibrary';
}
