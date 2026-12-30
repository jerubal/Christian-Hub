import { describe, expect, it } from 'vitest';
import {
  getBookTestament,
  parseSearchQuery,
  searchBibleBundle,
  splitHighlightSegments,
  type BibleBundle,
} from '../index';

const SAMPLE_BUNDLE: BibleBundle = {
  translation: 'WEB',
  name: 'World English Bible',
  version: '1.0.0',
  license: 'public_domain',
  source: 'test',
  books: {
    PSA: {
      '23': [
        'Yahweh is my shepherd; I shall lack nothing.',
        'He makes me lie down in green pastures. He leads me beside still waters.',
      ],
    },
    JHN: {
      '3': [
        'For God so loved the world, that he gave his only born Son, that whoever believes in him should not perish, but have eternal life.',
      ],
      '10': [
        'I am the good shepherd. The good shepherd lays down his life for the sheep.',
      ],
    },
  },
};

describe('Bible helpers & search', () => {
  it('identifies OT and NT canon cleanly', () => {
    expect(getBookTestament('PSA')).toBe('OT');
    expect(getBookTestament('JHN')).toBe('NT');
    expect(getBookTestament('XYZ')).toBeNull();
  });

  it('parses quoted phrases and keywords together', () => {
    expect(parseSearchQuery('"good shepherd" life')).toEqual({
      phrases: ['good shepherd'],
      keywords: ['life'],
      allTerms: ['good shepherd', 'life'],
    });
  });

  it('searches across testament and book filters', () => {
    const all = searchBibleBundle(SAMPLE_BUNDLE, { query: 'shepherd' });
    expect(all.total).toBe(2);
    expect(all.hits.map((h) => h.osis_id)).toEqual(['PSA.23.1', 'JHN.10.1']);

    const ntPhrase = searchBibleBundle(SAMPLE_BUNDLE, {
      query: '"good shepherd" life',
      testament: 'NT',
    });
    expect(ntPhrase.total).toBe(1);
    expect(ntPhrase.hits[0]?.osis_id).toBe('JHN.10.1');

    const bookOnly = searchBibleBundle(SAMPLE_BUNDLE, { query: 'God', book: 'PSA' });
    expect(bookOnly.total).toBe(0);
  });

  it('splits XSS-safe match highlight segments using word boundaries', () => {
    const segs = splitHighlightSegments('For God so loved the world with the Father', ['God', 'the', 'world']);
    expect(segs).toEqual([
      { text: 'For ', match: false },
      { text: 'God', match: true },
      { text: ' so loved ', match: false },
      { text: 'the', match: true },
      { text: ' ', match: false },
      { text: 'world', match: true },
      { text: ' with ', match: false },
      { text: 'the', match: true },
      { text: ' Father', match: false },
    ]);
  });
});
