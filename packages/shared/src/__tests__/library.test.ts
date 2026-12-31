import { describe, expect, it } from 'vitest';
import {
  addBookToBag,
  computeBagTotalsByCurrency,
  computeReadingPercent,
  filterAndSortBooks,
  parseOpenLibraryDocs,
  removeBookFromBag,
  toggleSavedBookId,
  type BookSummary,
} from '../index';

const FREE_BOOK: BookSummary = {
  id: 'free-1',
  title: 'Confessions',
  author: 'Augustine',
  category: 'Devotional',
  language: 'en',
  description: 'Classic prayers and reflections.',
  page_count: 10,
  has_text_layer: true,
  is_free: true,
  price_cents: 0,
  currency: 'USD',
  pdf_url: null,
  publish_year: '398',
};

const PAID_USD: BookSummary = {
  ...FREE_BOOK,
  id: 'paid-usd',
  title: 'Alpha Study Guide',
  is_free: false,
  price_cents: 900,
  currency: 'USD',
  category: 'Bible Study',
  publish_year: '2026',
};

const PAID_ETB: BookSummary = {
  ...FREE_BOOK,
  id: 'paid-etb',
  title: 'Psalms Evening Edition',
  is_free: false,
  price_cents: 45000,
  currency: 'ETB',
  category: 'Devotional',
  publish_year: '2025',
};

describe('library helpers (inspired by bookstore workflows)', () => {
  it('enforces one digital license per paid book and ignores free books in bag', () => {
    let bag = addBookToBag([], FREE_BOOK);
    expect(bag).toHaveLength(0);

    bag = addBookToBag(bag, PAID_USD, '2026-12-30T00:00:00Z');
    bag = addBookToBag(bag, PAID_USD, '2026-12-30T00:01:00Z');
    expect(bag).toHaveLength(1);

    bag = addBookToBag(bag, PAID_ETB);
    expect(computeBagTotalsByCurrency(bag)).toEqual([
      { currency: 'ETB', total_cents: 45000, count: 1 },
      { currency: 'USD', total_cents: 900, count: 1 },
    ]);

    bag = removeBookFromBag(bag, PAID_USD.id);
    expect(bag.map((i) => i.book.id)).toEqual(['paid-etb']);
  });

  it('toggles saved wishlist IDs and clamps reading progress percentage', () => {
    const added = toggleSavedBookId([], 'free-1');
    expect(added).toEqual(['free-1']);
    expect(toggleSavedBookId(added, 'free-1')).toEqual([]);

    expect(computeReadingPercent(0, 10)).toBe(0);
    expect(computeReadingPercent(3, 10)).toBe(30);
    expect(computeReadingPercent(15, 10)).toBe(100);
    expect(computeReadingPercent(2, 0)).toBe(0);
  });

  it('filters and sorts catalog books by tier, category, query, and year', () => {
    const books = [FREE_BOOK, PAID_USD, PAID_ETB];
    expect(filterAndSortBooks(books, { query: 'confess', tier: 'free' }).map((b) => b.id)).toEqual([
      'free-1',
    ]);
    expect(filterAndSortBooks(books, { query: '', sort: 'alpha' }).map((b) => b.id)).toEqual([
      'paid-usd',
      'free-1',
      'paid-etb',
    ]);
    expect(filterAndSortBooks(books, { query: '', sort: 'newest' }).map((b) => b.id)).toEqual([
      'paid-usd',
      'paid-etb',
      'free-1',
    ]);
  });

  it('defensively parses Open Library search docs and rejects unsafe keys', () => {
    const parsed = parseOpenLibraryDocs({
      docs: [
        {
          key: '/works/OL123W',
          title: 'Mere Christianity',
          author_name: ['C. S. Lewis'],
          cover_i: 98765,
          first_publish_year: 1952,
          subject: ['Apologetics', 'Faith', 'Theology', 'IgnoredFourth'],
        },
        { key: 'javascript:alert(1)', title: 'Bad Entry' },
        { key: '/works/OL456W', title: '' },
      ],
    });
    expect(parsed).toEqual([
      {
        key: '/works/OL123W',
        title: 'Mere Christianity',
        author: 'C. S. Lewis',
        cover_url: 'https://covers.openlibrary.org/b/id/98765-M.jpg',
        publish_year: '1952',
        subjects: ['Apologetics', 'Faith', 'Theology'],
      },
    ]);
  });
});
