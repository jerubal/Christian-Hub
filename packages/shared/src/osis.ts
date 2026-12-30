export const OSIS_BOOKS: Readonly<Record<string, string>> = {
  GEN: 'Genesis',
  EXO: 'Exodus',
  LEV: 'Leviticus',
  NUM: 'Numbers',
  DEU: 'Deuteronomy',
  JOS: 'Joshua',
  JDG: 'Judges',
  RUT: 'Ruth',
  '1SA': '1 Samuel',
  '2SA': '2 Samuel',
  '1KI': '1 Kings',
  '2KI': '2 Kings',
  '1CH': '1 Chronicles',
  '2CH': '2 Chronicles',
  EZR: 'Ezra',
  NEH: 'Nehemiah',
  EST: 'Esther',
  JOB: 'Job',
  PSA: 'Psalms',
  PRO: 'Proverbs',
  ECC: 'Ecclesiastes',
  SNG: 'Song of Solomon',
  ISA: 'Isaiah',
  JER: 'Jeremiah',
  LAM: 'Lamentations',
  EZK: 'Ezekiel',
  DAN: 'Daniel',
  HOS: 'Hosea',
  JOL: 'Joel',
  AMO: 'Amos',
  OBA: 'Obadiah',
  JON: 'Jonah',
  MIC: 'Micah',
  NAM: 'Nahum',
  HAB: 'Habakkuk',
  ZEP: 'Zephaniah',
  HAG: 'Haggai',
  ZEC: 'Zechariah',
  MAL: 'Malachi',
  MAT: 'Matthew',
  MRK: 'Mark',
  LUK: 'Luke',
  JHN: 'John',
  ACT: 'Acts',
  ROM: 'Romans',
  '1CO': '1 Corinthians',
  '2CO': '2 Corinthians',
  GAL: 'Galatians',
  EPH: 'Ephesians',
  PHP: 'Philippians',
  COL: 'Colossians',
  '1TH': '1 Thessalonians',
  '2TH': '2 Thessalonians',
  '1TI': '1 Timothy',
  '2TI': '2 Timothy',
  TIT: 'Titus',
  PHM: 'Philemon',
  HEB: 'Hebrews',
  JAS: 'James',
  '1PE': '1 Peter',
  '2PE': '2 Peter',
  '1JN': '1 John',
  '2JN': '2 John',
  '3JN': '3 John',
  JUD: 'Jude',
  REV: 'Revelation',
};

export interface ParsedOsisId {
  book: string;
  chapter: number;
  verse: number;
}

export interface ParsedOsisRange {
  start: ParsedOsisId;
  end: ParsedOsisId;
}

const OSIS_ID_PATTERN = /^([1-3]?[A-Z]{2,3})\.([1-9]\d*)\.([1-9]\d*)$/;

export function parseOsisId(input: string): ParsedOsisId | null {
  const match = OSIS_ID_PATTERN.exec(input.trim().toUpperCase());
  if (!match) return null;
  const [, book, chapterStr, verseStr] = match;
  if (!book || !chapterStr || !verseStr || !(book in OSIS_BOOKS)) return null;
  return {
    book,
    chapter: Number(chapterStr),
    verse: Number(verseStr),
  };
}

/**
 * Parses canonical OSIS ranges such as:
 * - "JHN.3.16"
 * - "PSA.23.1-6"
 * - "PHP.4.6-PHP.4.7"
 */
export function parseOsisRange(input: string): ParsedOsisRange | null {
  const trimmed = input.trim().toUpperCase();
  const dashParts = trimmed.split('-');
  if (dashParts.length === 1) {
    const start = parseOsisId(dashParts[0] ?? '');
    return start ? { start, end: start } : null;
  }
  if (dashParts.length !== 2) return null;

  const start = parseOsisId(dashParts[0] ?? '');
  if (!start) return null;

  const right = dashParts[1] ?? '';
  if (/^[1-9]\d*$/.test(right)) {
    const endVerse = Number(right);
    if (endVerse < start.verse) return null;
    return {
      start,
      end: { book: start.book, chapter: start.chapter, verse: endVerse },
    };
  }

  const end = parseOsisId(right);
  if (!end || end.book !== start.book) return null;
  if (
    end.chapter < start.chapter ||
    (end.chapter === start.chapter && end.verse < start.verse)
  ) {
    return null;
  }
  return { start, end };
}

export function isValidOsisRange(input: string): boolean {
  return parseOsisRange(input) !== null;
}

export function formatOsisDisplay(input: string): string {
  const parsed = parseOsisRange(input);
  if (!parsed) return input;
  const bookName = OSIS_BOOKS[parsed.start.book] ?? parsed.start.book;
  const { start, end } = parsed;

  if (start.chapter === end.chapter && start.verse === end.verse) {
    return `${bookName} ${start.chapter}:${start.verse}`;
  }
  if (start.chapter === end.chapter) {
    return `${bookName} ${start.chapter}:${start.verse}-${end.verse}`;
  }
  return `${bookName} ${start.chapter}:${start.verse}-${end.chapter}:${end.verse}`;
}
