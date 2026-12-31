import { describe, expect, it } from 'vitest';
import {
  LIBRARY_PAGE_SIZE,
  addBookToBag,
  buildLibrarySearchParams,
  computeBagTotalsByCurrency,
  computeReadingPercent,
  estimateReadingTimeLabel,
  filterAndSortBooks,
  isStoreEnabled,
  mergeReadingProgress,
  parseLibrarySearchParams,
  parseOpenLibraryBooks,
  parseOpenLibraryDocs,
  parseOpenLibraryWorkDetail,
  removeBookFromBag,
  searchAndFilterLibraryBooks,
  toggleSavedBookId,
  validateBookForPublish,
  validateBookReview,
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
  topics: ['Prayer', 'Grace'],
  related_bible_books: ['PSA', 'ROM'],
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
  related_bible_books: ['PRO', 'JAS'],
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
  related_bible_books: ['PSA'],
};

describe('library helpers (SRS Draft 1.0)', () => {
  it('defaults store to disabled for P1 free-first release (LIB-STO-06)', () => {
    expect(isStoreEnabled(undefined)).toBe(false);
    expect(isStoreEnabled('false')).toBe(false);
    expect(isStoreEnabled('true')).toBe(true);
    expect(isStoreEnabled(true)).toBe(true);
  });

  it('enforces one digital license per paid book and groups totals by currency', () => {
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

  it('merges offline and remote progress keeping latest page and union of bookmarks (LIB-PER-03)', () => {
    const merged = mergeReadingProgress(
      {
        book_id: 'free-1',
        last_read_page: 4,
        bookmarks: [2, 4],
        updated_at: '2026-12-31T08:00:00Z',
      },
      {
        book_id: 'free-1',
        last_read_page: 7,
        bookmarks: [1, 4, 6],
        updated_at: '2026-12-31T09:00:00Z',
      }
    );
    expect(merged).toEqual({
      book_id: 'free-1',
      last_read_page: 7,
      bookmarks: [1, 2, 4, 6],
      updated_at: '2026-12-31T09:00:00Z',
    });
  });

  it('tolerates minor spelling errors, filters by Bible book, and paginates by 24 (LIB-DIS-04..09)', () => {
    const typo = searchAndFilterLibraryBooks([FREE_BOOK, PAID_USD], { q: 'confesions' });
    expect(typo.items.map((b) => b.id)).toEqual(['free-1']);

    const byBible = searchAndFilterLibraryBooks([FREE_BOOK, PAID_USD, PAID_ETB], { bibleBook: 'PSA' });
    expect(byBible.items.map((b) => b.id).sort()).toEqual(['free-1', 'paid-etb']);

    const many = Array.from({ length: 30 }, (_, i) => ({
      ...FREE_BOOK,
      id: `b-${i}`,
      title: `Book ${String(i + 1).padStart(2, '0')}`,
    }));
    const page1 = searchAndFilterLibraryBooks(many, { page: 1 });
    const page2 = searchAndFilterLibraryBooks(many, { page: 2 });
    expect(LIBRARY_PAGE_SIZE).toBe(24);
    expect(page1.items).toHaveLength(24);
    expect(page2.items).toHaveLength(6);
    expect(page1.totalPages).toBe(2);

    const sp = buildLibrarySearchParams({ q: 'grace', category: 'Devotional', sort: 'newest', page: 2 });
    expect(parseLibrarySearchParams(sp)).toMatchObject({
      q: 'grace',
      category: 'Devotional',
      sort: 'newest',
      page: 2,
    });
  });

  it('blocks publishing books without license/attribution and validates reviews (LIB-ADM-02, LIB-COM-01)', () => {
    const missing = validateBookForPublish({ title: 'Book', author: 'Author', category: 'Classics' });
    expect(missing.valid).toBe(false);
    expect(missing.errors.length).toBeGreaterThanOrEqual(2);

    const ok = validateBookForPublish({
      title: 'Confessions',
      author: 'Augustine',
      category: 'Devotional',
      license_type: 'public_domain',
      attribution: 'Public Domain',
      is_free: true,
    });
    expect(ok.valid).toBe(true);

    expect(validateBookReview(0, 'bad').valid).toBe(false);
    expect(validateBookReview(5, 'Deeply encouraging read.').valid).toBe(true);
  });

  it('toggles saved IDs, computes percent, filters legacy helpers, and parses Open Library docs safely', () => {
    const added = toggleSavedBookId([], 'free-1');
    expect(toggleSavedBookId(added, 'free-1')).toEqual([]);
    expect(computeReadingPercent(3, 10)).toBe(30);
    expect(filterAndSortBooks([FREE_BOOK, PAID_USD], { query: '', sort: 'alpha' })[0]?.id).toBe('paid-usd');

    const parsed = parseOpenLibraryDocs({
      docs: [
        {
          key: '/works/OL123W',
          title: 'Mere Christianity',
          author_name: ['C. S. Lewis'],
          cover_i: 98765,
          first_publish_year: 1952,
          subject: ['Apologetics', 'Faith'],
        },
        { key: 'javascript:alert(1)', title: 'Bad Entry' },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.cover_url).toBe('https://covers.openlibrary.org/b/id/98765-M.jpg');
  });

  it('maps Open Library docs and work details into full internal BookSummary metadata', () => {
    const mapped = parseOpenLibraryBooks(
      {
        docs: [
          {
            key: '/works/OL456W',
            title: 'Knowing God',
            author_name: ['J. I. Packer', 'Guest Editor'],
            cover_i: 123456,
            first_publish_year: 1973,
            number_of_pages_median: 286,
            edition_count: 14,
            publisher: ['InterVarsity Press'],
            isbn: ['9780830816507'],
            language: ['eng'],
            ratings_average: 4.52,
            ratings_count: 89,
            ebook_access: 'borrowable',
            ia: ['knowinggod00pack'],
            subject: ['Theology', 'Christian life'],
          },
        ],
      },
      'Theology'
    );
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      id: 'ol-OL456W',
      title: 'Knowing God',
      author: 'J. I. Packer, Guest Editor',
      page_count: 286,
      edition_count: 14,
      publisher: 'InterVarsity Press',
      isbn: '9780830816507',
      language: 'en',
      rating_average: 4.52,
      rating_count: 89,
      ebook_access: 'borrowable',
      ia_id: 'knowinggod00pack',
      source_kind: 'openlibrary',
    });

    const detail = parseOpenLibraryWorkDetail({
      description: { type: '/type/text', value: 'A classic guide to knowing God personally.' },
      subtitle: 'Updated Edition',
      subjects: ['God', 'Faith'],
      excerpts: [{ excerpt: 'What matters supremely is the fact that God knows me.' }],
    });
    expect(detail.description).toBe('A classic guide to knowing God personally.');
    expect(detail.subtitle).toBe('Updated Edition');
    expect(detail.excerpts).toHaveLength(1);
  });

  it('estimates approximate reading time honestly and hides it when unknown (§13.1)', () => {
    expect(estimateReadingTimeLabel(0)).toBeNull();
    expect(estimateReadingTimeLabel(-4)).toBeNull();
    expect(estimateReadingTimeLabel(12)).toBe('about 12 min');
    expect(estimateReadingTimeLabel(62)).toBe('about 1 hour');
    expect(estimateReadingTimeLabel(180)).toBe('about 3 hours');
  });
});
