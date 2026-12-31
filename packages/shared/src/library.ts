import type { BookSummary } from './community';

export interface BagItem {
  book: BookSummary;
  added_at: string;
}

export interface CurrencySubtotal {
  currency: string;
  total_cents: number;
  count: number;
}

export interface OpenLibraryDiscoveryBook {
  key: string;
  title: string;
  author: string;
  cover_url: string | null;
  publish_year: string | null;
  subjects: string[];
}

export interface BookFilterOptions {
  query: string;
  tier?: 'all' | 'free' | 'paid';
  category?: string;
  sort?: 'featured' | 'alpha' | 'newest';
}

/**
 * Adds a paid digital book to the shopping bag.
 * Unlike physical bookstores, digital ebooks enforce 1 license per title and reject free classics.
 */
export function addBookToBag(
  items: readonly BagItem[],
  book: BookSummary,
  nowIso = new Date().toISOString()
): BagItem[] {
  if (book.is_free) return [...items];
  if (items.some((it) => it.book.id === book.id)) return [...items];
  return [{ book, added_at: nowIso }, ...items];
}

export function removeBookFromBag(items: readonly BagItem[], bookId: string): BagItem[] {
  return items.filter((it) => it.book.id !== bookId);
}

/**
 * Groups subtotals by ISO currency code so mixed USD/ETB bags never sum incompatible units.
 */
export function computeBagTotalsByCurrency(items: readonly BagItem[]): CurrencySubtotal[] {
  const byCurrency = new Map<string, CurrencySubtotal>();
  for (const item of items) {
    const code = item.book.currency.toUpperCase();
    const current = byCurrency.get(code) ?? { currency: code, total_cents: 0, count: 0 };
    current.total_cents += Math.max(0, Math.round(item.book.price_cents));
    current.count += 1;
    byCurrency.set(code, current);
  }
  return Array.from(byCurrency.values()).sort((a, b) => a.currency.localeCompare(b.currency));
}

export function toggleSavedBookId(ids: readonly string[], bookId: string): string[] {
  return ids.includes(bookId) ? ids.filter((id) => id !== bookId) : [bookId, ...ids];
}

export function computeReadingPercent(lastReadPage: number, pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount <= 0) return 0;
  if (!Number.isFinite(lastReadPage) || lastReadPage <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((lastReadPage / pageCount) * 100)));
}

export function filterAndSortBooks(
  books: readonly BookSummary[],
  options: BookFilterOptions
): BookSummary[] {
  const q = options.query.normalize('NFC').toLowerCase().trim();
  const tier = options.tier ?? 'all';
  const category = options.category ?? 'all';
  const sort = options.sort ?? 'featured';

  const filtered = books.filter((b) => {
    if (tier === 'free' && !b.is_free) return false;
    if (tier === 'paid' && b.is_free) return false;
    if (category !== 'all' && b.category !== category) return false;
    if (!q) return true;
    const hay = `${b.title} ${b.author} ${b.category} ${b.description} ${b.publish_year ?? ''}`
      .normalize('NFC')
      .toLowerCase();
    return hay.includes(q);
  });

  if (sort === 'alpha') {
    return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
  }
  if (sort === 'newest') {
    return [...filtered].sort((a, b) => {
      const ya = Number.parseInt(a.publish_year ?? '0', 10) || 0;
      const yb = Number.parseInt(b.publish_year ?? '0', 10) || 0;
      return yb - ya || a.title.localeCompare(b.title);
    });
  }
  return filtered;
}

/**
 * Defensively parses Open Library search JSON responses for the external Discovery view.
 * Validates cover IDs numerically so only safe https://covers.openlibrary.org URLs are produced.
 */
export function parseOpenLibraryDocs(payload: unknown): OpenLibraryDiscoveryBook[] {
  if (!payload || typeof payload !== 'object') return [];
  const docs = (payload as { docs?: unknown }).docs;
  if (!Array.isArray(docs)) return [];

  const results: OpenLibraryDiscoveryBook[] = [];
  for (const raw of docs) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const key = typeof rec.key === 'string' && rec.key.startsWith('/works/') ? rec.key : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!key || !title) continue;

    const authors = Array.isArray(rec.author_name) ? rec.author_name : [];
    const author =
      typeof authors[0] === 'string' && authors[0].trim() ? authors[0].trim() : 'Unknown author';

    const coverId = typeof rec.cover_i === 'number' && Number.isInteger(rec.cover_i) && rec.cover_i > 0
      ? rec.cover_i
      : null;
    const cover_url = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null;

    const publish_year =
      typeof rec.first_publish_year === 'number' && Number.isInteger(rec.first_publish_year)
        ? String(rec.first_publish_year)
        : null;

    const rawSubjects = Array.isArray(rec.subject) ? rec.subject : [];
    const subjects = rawSubjects
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .slice(0, 3);

    results.push({ key, title, author, cover_url, publish_year, subjects });
  }
  return results;
}
