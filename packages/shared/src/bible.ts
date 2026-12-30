import { OSIS_BOOKS } from './osis';

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const OLD_TESTAMENT_BOOKS: readonly string[] = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
];

export const NEW_TESTAMENT_BOOKS: readonly string[] = [
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH',
  'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
  '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];

const OT_SET = new Set(OLD_TESTAMENT_BOOKS);
const NT_SET = new Set(NEW_TESTAMENT_BOOKS);

export function getBookTestament(bookCode: string): 'OT' | 'NT' | null {
  const upper = bookCode.toUpperCase();
  if (OT_SET.has(upper)) return 'OT';
  if (NT_SET.has(upper)) return 'NT';
  return null;
}

export interface BibleBundle {
  translation: string;
  name: string;
  version: string;
  license: 'public_domain' | 'creative_commons' | 'publisher_licensed';
  source: string;
  books: Record<string, Record<string, string[]>>;
}

export interface BibleSearchOptions {
  query: string;
  testament?: 'ALL' | 'OT' | 'NT';
  book?: string;
  limit?: number;
}

export interface BibleSearchHit {
  osis_id: string;
  book: string;
  book_name: string;
  chapter: number;
  verse: number;
  text: string;
  matched_terms: string[];
}

export interface ParsedSearchQuery {
  phrases: string[];
  keywords: string[];
  allTerms: string[];
}

/**
 * Parses a Bible search string into exact quoted phrases and keywords.
 * Example: '"good shepherd" psalm' -> phrases: ['good shepherd'], keywords: ['psalm']
 */
export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const normalized = rawQuery.normalize('NFC').toLowerCase().trim();
  const phrases: string[] = [];
  const withoutPhrases = normalized.replace(/"([^"]+)"/g, (_match, group: string) => {
    const clean = group.trim();
    if (clean.length > 0) phrases.push(clean);
    return ' ';
  });

  const keywords = withoutPhrases
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((token) => token.length > 0);

  return {
    phrases,
    keywords,
    allTerms: [...phrases, ...keywords],
  };
}

export function matchesParsedQuery(text: string, parsed: ParsedSearchQuery): boolean {
  if (parsed.allTerms.length === 0) return false;
  const hay = text.normalize('NFC').toLowerCase();
  for (const phrase of parsed.phrases) {
    if (!hay.includes(phrase)) return false;
  }
  for (const word of parsed.keywords) {
    if (!hay.includes(word)) return false;
  }
  return true;
}

export function searchBibleBundle(
  bundle: BibleBundle,
  options: BibleSearchOptions
): { hits: BibleSearchHit[]; total: number } {
  const parsed = parseSearchQuery(options.query);
  if (parsed.allTerms.length === 0) {
    return { hits: [], total: 0 };
  }

  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  const testament = options.testament ?? 'ALL';
  const bookFilter = options.book ? options.book.toUpperCase() : null;
  const bookOrder = [...OLD_TESTAMENT_BOOKS, ...NEW_TESTAMENT_BOOKS];

  const hits: BibleSearchHit[] = [];
  let total = 0;

  for (const bookCode of bookOrder) {
    if (bookFilter && bookCode !== bookFilter) continue;
    if (testament === 'OT' && !OT_SET.has(bookCode)) continue;
    if (testament === 'NT' && !NT_SET.has(bookCode)) continue;

    const chapters = bundle.books[bookCode];
    if (!chapters) continue;

    const chapterNums = Object.keys(chapters)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    for (const chapterNum of chapterNums) {
      const verses = chapters[String(chapterNum)];
      if (!verses) continue;
      for (let i = 0; i < verses.length; i += 1) {
        const text = verses[i];
        if (!text) continue;
        if (matchesParsedQuery(text, parsed)) {
          total += 1;
          if (hits.length < limit) {
            const verseNum = i + 1;
            hits.push({
              osis_id: `${bookCode}.${chapterNum}.${verseNum}`,
              book: bookCode,
              book_name: OSIS_BOOKS[bookCode] ?? bookCode,
              chapter: chapterNum,
              verse: verseNum,
              text,
              matched_terms: parsed.allTerms,
            });
          }
        }
      }
    }
  }

  return { hits, total };
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Splits verse text into XSS-safe highlight segments (zero innerHTML usage).
 */
export function splitHighlightSegments(text: string, terms: readonly string[]): HighlightSegment[] {
  const cleanTerms = Array.from(new Set(terms.map((t) => t.trim()).filter((t) => t.length > 0)));
  if (cleanTerms.length === 0 || text.length === 0) {
    return [{ text, match: false }];
  }

  const escaped = cleanTerms
    .sort((a, b) => b.length - a.length)
    .map((term) => {
      const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Use word boundaries for single words so "the" doesn't highlight inside "Father"
      return /\s/.test(term) ? safe : `\\b${safe}\\b`;
    });
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  const out: HighlightSegment[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) continue;
    out.push({ text: part, match: i % 2 === 1 });
  }
  return out;
}
