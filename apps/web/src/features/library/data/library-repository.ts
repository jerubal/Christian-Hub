import {
  addBookToBag,
  parseOpenLibraryDocs,
  removeBookFromBag,
  toggleSavedBookId,
  type BagItem,
  type BookSummary,
  type OpenLibraryDiscoveryBook,
} from '@christian-hub/shared';
import { localDb } from '../../../lib/db';

const WISHLIST_KEY = 'chub-book-wishlist';
const BAG_KEY = 'chub-book-bag';
export const LIBRARY_STATE_CHANGED = 'chub-library-state-changed';

function emitChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LIBRARY_STATE_CHANGED));
  }
}

// ----------------------------------------------------------------------------
// Wishlist / Saved for later (inspired by grace_book_store favorites/wishlist)
// ----------------------------------------------------------------------------
export function getWishlistIds(): string[] {
  try {
    const raw = localStorage.getItem(WISHLIST_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleWishlistBook(bookId: string): { saved: boolean; ids: string[] } {
  const current = getWishlistIds();
  const next = toggleSavedBookId(current, bookId);
  try {
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  emitChange();
  return { saved: next.includes(bookId), ids: next };
}

// ----------------------------------------------------------------------------
// Digital Bookstore Bag (1 license per unique paid book; zero mock payment)
// ----------------------------------------------------------------------------
export function getBagItems(): BagItem[] {
  try {
    const raw = localStorage.getItem(BAG_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is BagItem => Boolean(x && typeof x === 'object' && 'book' in x))
      : [];
  } catch {
    return [];
  }
}

function saveBagItems(items: BagItem[]): void {
  try {
    localStorage.setItem(BAG_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
  emitChange();
}

export function addToBookBag(book: BookSummary): { added: boolean; items: BagItem[] } {
  const current = getBagItems();
  const next = addBookToBag(current, book);
  const added = next.length > current.length;
  if (added) saveBagItems(next);
  return { added, items: next };
}

export function removeFromBookBag(bookId: string): BagItem[] {
  const next = removeBookFromBag(getBagItems(), bookId);
  saveBagItems(next);
  return next;
}

export function clearBookBag(): void {
  saveBagItems([]);
}

// ----------------------------------------------------------------------------
// Offline PDF Cache inventory (for My Library -> Offline tab)
// ----------------------------------------------------------------------------
export async function listOfflineBookIds(): Promise<Set<string>> {
  try {
    const rows = await localDb.reading_cache.toArray();
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.book_id.startsWith('enc:') ? row.book_id.slice(4) : row.book_id);
    }
    return ids;
  } catch {
    return new Set();
  }
}

// ----------------------------------------------------------------------------
// External Open Library public discovery search (read-only metadata + covers)
// ----------------------------------------------------------------------------
const discoveryCache = new Map<string, { ts: number; books: OpenLibraryDiscoveryBook[] }>();
const CACHE_TTL_MS = 5 * 60_000;

export async function searchOpenLibraryCatalog(
  query: string,
  signal?: AbortSignal
): Promise<{ books: OpenLibraryDiscoveryBook[]; error: string | null }> {
  const clean = query.trim();
  if (!clean) return { books: [], error: null };

  const cacheKey = clean.toLowerCase();
  const cached = discoveryCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { books: cached.books, error: null };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      books: [],
      error: 'You are offline. Public catalog discovery needs an internet connection — your classics stay ready offline.',
    };
  }

  try {
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(clean)}&limit=18&fields=key,title,author_name,cover_i,first_publish_year,subject`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      return { books: [], error: `Could not reach Open Library (${res.status}).` };
    }
    const payload = (await res.json()) as unknown;
    const books = parseOpenLibraryDocs(payload);
    discoveryCache.set(cacheKey, { ts: Date.now(), books });
    return { books, error: null };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return { books: [], error: null };
    }
    return {
      books: [],
      error: 'Unable to reach Open Library right now. Browse the built-in Classics offline instead.',
    };
  }
}
