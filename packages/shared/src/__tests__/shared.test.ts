import { describe, expect, it } from 'vitest';
import {
  MAX_PAID_CHAT_QUOTE_CHARS,
  buildAudioLink,
  buildBibleLink,
  buildLibraryLink,
  buildVideoLink,
  formatOsisDisplay,
  formatTimestamp,
  isValidOsisRange,
  parseOsisRange,
  truncateExcerpt,
} from '../index';

describe('OSIS helpers', () => {
  it('parses single verses and ranges', () => {
    expect(parseOsisRange('jhn.3.16')).toEqual({
      start: { book: 'JHN', chapter: 3, verse: 16 },
      end: { book: 'JHN', chapter: 3, verse: 16 },
    });
    expect(parseOsisRange('PSA.23.1-6')).toEqual({
      start: { book: 'PSA', chapter: 23, verse: 1 },
      end: { book: 'PSA', chapter: 23, verse: 6 },
    });
    expect(isValidOsisRange('ZZZ.1.1')).toBe(false);
    expect(isValidOsisRange('PSA.23.6-1')).toBe(false);
  });

  it('formats canonical OSIS IDs for display', () => {
    expect(formatOsisDisplay('JHN.3.16')).toBe('John 3:16');
    expect(formatOsisDisplay('PHP.4.6-7')).toBe('Philippians 4:6-7');
    expect(formatOsisDisplay('1CO.13.4-1CO.13.7')).toBe('1 Corinthians 13:4-7');
  });
});

describe('deep links & timestamps', () => {
  it('builds validated canonical routes', () => {
    expect(buildBibleLink('web', 'jhn.3.16')).toBe('/bible/WEB/JHN.3.16');
    expect(() => buildBibleLink('WEB', 'bad-ref')).toThrow();
    expect(buildAudioLink('track-1', 420.8)).toBe('/audio/track-1?t=420');
    expect(buildVideoLink('vid-9', 862)).toBe('/video/vid-9?t=862');
    expect(buildLibraryLink('book-2', 42.9)).toBe('/library/book-2?page=42');
  });

  it('formats timestamps cleanly', () => {
    expect(formatTimestamp(65)).toBe('01:05');
    expect(formatTimestamp(3723)).toBe('1:02:03');
  });
});

describe('quote excerpt cap', () => {
  it('caps paid PDF chat excerpts at 500 characters', () => {
    const longText = 'Grace '.repeat(120);
    const result = truncateExcerpt(longText, MAX_PAID_CHAT_QUOTE_CHARS);
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(MAX_PAID_CHAT_QUOTE_CHARS);
    expect(result.text.endsWith('…')).toBe(true);
  });
});
