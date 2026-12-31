import {
  addBookToBag,
  isStoreEnabled,
  mergeReadingProgress,
  parseOpenLibraryBooks,
  parseOpenLibraryDocs,
  parseOpenLibraryWorkDetail,
  removeBookFromBag,
  type BagItem,
  type BookAuditEntry,
  type BookCollection,
  type BookHighlightColor,
  type BookHighlightRecord,
  type BookReviewRecord,
  type BookSummary,
  type GroupReadingPlan,
  type OpenLibraryDiscoveryBook,
  type OpenLibraryWorkDetail,
  type ReadingProgressSnapshot,
  type ShelfStatus,
} from '@christian-hub/shared';
import { listLocalReports, saveLocalReports } from '../../../lib/community-store';
import { localDb } from '../../../lib/db';
import {
  getAllReadingProgressMap,
  getReadingProgress,
  loadBookCatalog,
  saveReadingProgress,
} from '../../../lib/library-store';
import { supabase } from '../../../lib/supabase';
import { BUILTIN_COLLECTIONS } from './classic-books';

/**
 * LIB-STO-06: Phase 1 launches free-first. Set VITE_STORE_ENABLED=true only in Phase 3.
 */
export const REVIEWS_ENABLED = isStoreEnabled(
  import.meta.env.VITE_LIBRARY_REVIEWS_ENABLED as string | undefined
);

export const STORE_ENABLED = isStoreEnabled(
  import.meta.env.VITE_STORE_ENABLED as string | undefined
);

const WISHLIST_LEGACY_KEY = 'chub-book-wishlist';
const SHELVES_KEY = 'chub-book-shelves';
const BAG_KEY = 'chub-book-bag';
const HIGHLIGHTS_KEY = 'chub-book-highlights';
const REVIEWS_KEY = 'chub-book-reviews';
const COLLECTIONS_KEY = 'chub-library-collections-v2';
const ADMIN_BOOKS_KEY = 'chub-library-admin-books';
const AUDIT_KEY = 'chub-library-audit-logs';
const GROUP_READING_KEY = 'chub-library-group-reading';

export const LIBRARY_STATE_CHANGED = 'chub-library-state-changed';

function emitChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LIBRARY_STATE_CHANGED));
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

// ----------------------------------------------------------------------------
// Unified Library Catalog (screens read data strictly through this repository)
// ----------------------------------------------------------------------------
export function listAdminLocalBooks(): BookSummary[] {
  return readJson<BookSummary[]>(ADMIN_BOOKS_KEY, []);
}

// ----------------------------------------------------------------------------
// Internal Open Library Catalog Integration (cached, offline-resilient)
// ----------------------------------------------------------------------------
const OL_FIELDS =
  'key,title,author_name,cover_i,first_publish_year,number_of_pages_median,edition_count,publisher,isbn,language,ratings_average,ratings_count,ebook_access,public_scan_b,ia,subject,first_sentence';
const OL_CATALOG_CACHE_KEY = 'chub-ol-catalog-v2';
const OL_BOOK_STORE_KEY = 'chub-ol-book-store-v1';
const OL_CATALOG_TTL_MS = 30 * 60_000;

export const OPEN_LIBRARY_SHELVES: ReadonlyArray<{
  id: string;
  slug: string;
  title: string;
  description: string;
  query: string;
  category: string;
}> = [
  {
    id: 'ol-shelf-marriage',
    slug: 'marriage-and-family',
    title: 'Marriage and family',
    description: 'Encouraging reads on love, parenting, and faithful homes.',
    query: 'christian marriage family',
    category: 'Family',
  },
  {
    id: 'ol-shelf-prayer',
    slug: 'prayer-open-library',
    title: 'More on prayer',
    description: 'Timeless and modern books on prayer from Open Library.',
    query: 'christian prayer',
    category: 'Prayer',
  },
  {
    id: 'ol-shelf-bible',
    slug: 'bible-study-open-library',
    title: 'Bible study',
    description: 'Study guides, Psalms reflections, and Scripture companions.',
    query: 'bible commentary psalms',
    category: 'Bible Study',
  },
];

interface CachedOlCatalog {
  ts: number;
  shelves: Array<{ id: string; books: BookSummary[] }>;
}

export function getStoredOpenLibraryBooks(): Record<string, BookSummary> {
  return readJson<Record<string, BookSummary>>(OL_BOOK_STORE_KEY, {});
}

export function cacheOpenLibraryBookRecords(list: readonly BookSummary[]): void {
  if (list.length === 0) return;
  const map = getStoredOpenLibraryBooks();
  for (const b of list) {
    if (b.source_kind === 'openlibrary') map[b.id] = b;
  }
  // Keep latest ~250 records so localStorage stays compact
  const entries = Object.entries(map);
  if (entries.length > 250) {
    const trimmed = Object.fromEntries(entries.slice(entries.length - 250));
    writeJson(OL_BOOK_STORE_KEY, trimmed);
  } else {
    writeJson(OL_BOOK_STORE_KEY, map);
  }
}

export async function searchOpenLibraryBooks(
  query: string,
  options: { category?: string; limit?: number; signal?: AbortSignal } = {}
): Promise<{ books: BookSummary[]; error: string | null }> {
  const clean = query.trim();
  if (!clean) return { books: [], error: null };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      books: [],
      error: 'You are offline — showing saved and built-in library metadata.',
    };
  }
  try {
    const limit = Math.min(24, Math.max(4, options.limit ?? 12));
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(clean)}&limit=${limit}&fields=${OL_FIELDS}`;
    const res = await fetch(url, { signal: options.signal });
    if (!res.ok) return { books: [], error: `Open Library returned ${res.status}.` };
    const books = parseOpenLibraryBooks(await res.json(), options.category ?? 'Christian Library');
    cacheOpenLibraryBookRecords(books);
    return { books, error: null };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return { books: [], error: null };
    return { books: [], error: 'Unable to reach Open Library right now.' };
  }
}

export async function loadOpenLibraryShelves(options?: {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<{
  collections: BookCollection[];
  books: BookSummary[];
  error: string | null;
  fromCache: boolean;
}> {
  const cached = readJson<CachedOlCatalog | null>(OL_CATALOG_CACHE_KEY, null);
  const freshEnough = cached && Date.now() - cached.ts < OL_CATALOG_TTL_MS && !options?.forceRefresh;

  const toResult = (data: CachedOlCatalog, fromCache: boolean, error: string | null) => {
    const collections: BookCollection[] = [];
    const seen = new Map<string, BookSummary>();
    OPEN_LIBRARY_SHELVES.forEach((def, idx) => {
      const shelfData = data.shelves.find((s) => s.id === def.id);
      const list = shelfData?.books ?? [];
      for (const b of list) seen.set(b.id, b);
      if (list.length > 0) {
        collections.push({
          id: def.id,
          slug: def.slug,
          title: def.title,
          description: def.description,
          display_order: 10 + idx,
          book_ids: list.map((b) => b.id),
          is_published: true,
        });
      }
    });
    return { collections, books: Array.from(seen.values()), error, fromCache };
  };

  if (freshEnough && cached) {
    return toResult(cached, true, null);
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cached) return toResult(cached, true, 'Offline — showing cached Open Library catalog.');
    return { collections: [], books: [], error: 'Offline — Open Library catalog unavailable.', fromCache: false };
  }

  const results = await Promise.all(
    OPEN_LIBRARY_SHELVES.map(async (def) => {
      const res = await searchOpenLibraryBooks(def.query, {
        category: def.category,
        limit: 8,
        signal: options?.signal,
      });
      return { id: def.id, books: res.books, error: res.error };
    })
  );

  const anyBooks = results.some((r) => r.books.length > 0);
  if (!anyBooks) {
    if (cached) return toResult(cached, true, 'Using cached Open Library metadata (live refresh unavailable).');
    const firstErr = results.find((r) => r.error)?.error ?? 'Unable to load Open Library catalog.';
    return { collections: [], books: [], error: firstErr, fromCache: false };
  }

  const snapshot: CachedOlCatalog = {
    ts: Date.now(),
    shelves: results.map((r) => ({ id: r.id, books: r.books })),
  };
  writeJson(OL_CATALOG_CACHE_KEY, snapshot);
  return toResult(snapshot, false, null);
}

export async function loadOpenLibraryWorkMetadata(
  bookId: string
): Promise<OpenLibraryWorkDetail | null> {
  if (!bookId.startsWith('ol-')) return null;
  const workId = bookId.slice(3).replace(/[^A-Za-z0-9_-]/g, '');
  if (!workId) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch(`https://openlibrary.org/works/${workId}.json`);
    if (!res.ok) return null;
    const detail = parseOpenLibraryWorkDetail(await res.json());
    // Persist enriched description back into local book store for offline revisits
    const map = getStoredOpenLibraryBooks();
    const existing = map[bookId];
    if (existing) {
      map[bookId] = {
        ...existing,
        description: detail.description || existing.description,
        topics: detail.subjects.length > 0 ? detail.subjects : existing.topics,
        sample_pages:
          detail.excerpts.length > 0 ? detail.excerpts : existing.sample_pages,
      };
      writeJson(OL_BOOK_STORE_KEY, map);
    }
    return detail;
  } catch {
    return null;
  }
}

export async function getLibraryCatalog(options?: {
  includeUnpublished?: boolean;
}): Promise<{ books: BookSummary[]; isSampleData: boolean }> {
  const base = await loadBookCatalog();
  const overrides = listAdminLocalBooks();
  const storedOl = Object.values(getStoredOpenLibraryBooks());
  const map = new Map<string, BookSummary>();
  for (const b of base.books) map.set(b.id, b);
  for (const b of storedOl) map.set(b.id, b);
  for (const b of overrides) map.set(b.id, b);
  let all = Array.from(map.values());
  if (!options?.includeUnpublished) {
    all = all.filter((b) => b.is_published !== false);
  }
  return { books: all, isSampleData: base.isSampleData };
}

export function saveAdminBook(
  book: BookSummary,
  actorDisplay: string,
  action: BookAuditEntry['action'],
  summary: string
): BookSummary[] {
  const current = listAdminLocalBooks();
  const idx = current.findIndex((b) => b.id === book.id);
  const next = idx >= 0 ? current.map((b) => (b.id === book.id ? book : b)) : [book, ...current];
  writeJson(ADMIN_BOOKS_KEY, next);
  appendBookAuditLog({
    id: crypto.randomUUID(),
    book_id: book.id,
    book_title: book.title,
    actor_display: actorDisplay,
    action,
    summary,
    created_at: new Date().toISOString(),
  });
  emitChange();
  return next;
}

// ----------------------------------------------------------------------------
// Recent Library Searches (§14.4)
// ----------------------------------------------------------------------------
const RECENT_SEARCHES_KEY = 'chub-library-recent-searches';

export function getLibraryRecentSearches(): string[] {
  return readJson<string[]>(RECENT_SEARCHES_KEY, []).filter((s) => typeof s === 'string');
}

export function pushLibraryRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return getLibraryRecentSearches();
  const next = [
    clean,
    ...getLibraryRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 8);
  writeJson(RECENT_SEARCHES_KEY, next);
  return next;
}

export function clearLibraryRecentSearches(): void {
  writeJson(RECENT_SEARCHES_KEY, []);
}

export function listBookAuditLogs(): BookAuditEntry[] {
  return readJson<BookAuditEntry[]>(AUDIT_KEY, []);
}

export function appendBookAuditLog(entry: BookAuditEntry): void {
  const existing = listBookAuditLogs();
  writeJson(AUDIT_KEY, [entry, ...existing].slice(0, 100));
}

// ----------------------------------------------------------------------------
// Admin-Curated Shelves / Collections (LIB-DIS-02, LIB-ADM-04)
// ----------------------------------------------------------------------------
export function getCollections(includeUnpublished = false): BookCollection[] {
  const stored = readJson<BookCollection[]>(COLLECTIONS_KEY, []);
  const list = stored.length > 0 ? stored : BUILTIN_COLLECTIONS;
  return [...list]
    .filter((c) => includeUnpublished || c.is_published)
    .sort((a, b) => a.display_order - b.display_order);
}

export function saveCollection(
  col: BookCollection,
  actorDisplay = 'Admin'
): BookCollection[] {
  const current = getCollections(true);
  const idx = current.findIndex((c) => c.id === col.id);
  const next = idx >= 0 ? current.map((c) => (c.id === col.id ? col : c)) : [...current, col];
  writeJson(COLLECTIONS_KEY, next);
  appendBookAuditLog({
    id: crypto.randomUUID(),
    book_id: col.id,
    book_title: col.title,
    actor_display: actorDisplay,
    action: 'shelf_updated',
    summary: `Saved curated shelf "${col.title}" (${col.book_ids.length} books).`,
    created_at: new Date().toISOString(),
  });
  emitChange();
  return next;
}

export function reorderCollections(
  collectionId: string,
  direction: 'up' | 'down'
): BookCollection[] {
  const ordered = getCollections(true);
  const idx = ordered.findIndex((c) => c.id === collectionId);
  if (idx < 0) return ordered;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;
  const copy = [...ordered];
  const [moved] = copy.splice(idx, 1);
  if (!moved) return ordered;
  copy.splice(swapIdx, 0, moved);
  const reindexed = copy.map((c, i) => ({ ...c, display_order: i + 1 }));
  writeJson(COLLECTIONS_KEY, reindexed);
  emitChange();
  return reindexed;
}

// ----------------------------------------------------------------------------
// Personal Shelves (LIB-PER-01: Want to read, Reading, Finished, Purchased)
// Migrates legacy wishlist IDs seamlessly into `want_to_read`.
// ----------------------------------------------------------------------------
export function getShelfMap(): Record<string, ShelfStatus> {
  const map = readJson<Record<string, ShelfStatus>>(SHELVES_KEY, {});
  const legacyIds = readJson<string[]>(WISHLIST_LEGACY_KEY, []);
  if (legacyIds.length > 0 && Object.keys(map).length === 0) {
    for (const id of legacyIds) {
      map[id] = 'want_to_read';
    }
    writeJson(SHELVES_KEY, map);
  }
  return map;
}

export function getBookShelfStatus(bookId: string): ShelfStatus | null {
  return getShelfMap()[bookId] ?? null;
}

export function setBookShelfStatus(
  bookId: string,
  status: ShelfStatus | null,
  userId?: string | null
): Record<string, ShelfStatus> {
  const map = { ...getShelfMap() };
  if (status === null) delete map[bookId];
  else map[bookId] = status;
  writeJson(SHELVES_KEY, map);

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(bookId)) {
    if (status === null) {
      void supabase.from('user_library').delete().eq('user_id', userId).eq('book_id', bookId);
    } else {
      void supabase.from('user_library').upsert({
        user_id: userId,
        book_id: bookId,
        source: status === 'purchased' ? 'purchase' : 'free',
        shelf_status: status,
      });
    }
  }
  emitChange();
  return map;
}

export function getWishlistIds(): string[] {
  const map = getShelfMap();
  return Object.entries(map)
    .filter(([, s]) => s === 'want_to_read')
    .map(([id]) => id);
}

export function toggleWishlistBook(bookId: string): { saved: boolean; ids: string[] } {
  const current = getBookShelfStatus(bookId);
  if (current === 'want_to_read') {
    setBookShelfStatus(bookId, null);
    return { saved: false, ids: getWishlistIds() };
  }
  setBookShelfStatus(bookId, 'want_to_read');
  return { saved: true, ids: getWishlistIds() };
}

// ----------------------------------------------------------------------------
// Reading Progress Merge & Sync (LIB-PER-03)
// ----------------------------------------------------------------------------
export async function loadMergedBookProgress(
  bookId: string,
  userId?: string | null
): Promise<ReadingProgressSnapshot> {
  const local = getReadingProgress(bookId);
  if (!supabase || !userId || !/^[0-9a-f-]{36}$/i.test(bookId)) {
    return local;
  }
  const { data } = await supabase
    .from('reading_progress')
    .select('last_read_page, bookmarks, updated_at')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .maybeSingle();

  if (!data) return local;
  const remote: ReadingProgressSnapshot = {
    book_id: bookId,
    last_read_page: Number(data.last_read_page ?? 1),
    bookmarks: Array.isArray(data.bookmarks)
      ? data.bookmarks
          .map((item) =>
            typeof item === 'number'
              ? item
              : Number((item as { page?: number })?.page ?? 0)
          )
          .filter((p) => p >= 1)
      : [],
    updated_at: String(data.updated_at ?? new Date().toISOString()),
  };
  const merged = mergeReadingProgress(local, remote) ?? local;
  await saveReadingProgress(merged, userId);
  return merged;
}

export { getAllReadingProgressMap, getReadingProgress, saveReadingProgress };

// ----------------------------------------------------------------------------
// Book Highlights & Private Notes (LIB-PER-05, strictly private to owner)
// ----------------------------------------------------------------------------
export function listBookHighlights(bookId?: string): BookHighlightRecord[] {
  const all = readJson<BookHighlightRecord[]>(HIGHLIGHTS_KEY, []);
  const filtered = bookId ? all.filter((h) => h.book_id === bookId) : all;
  return [...filtered].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

export function saveBookHighlight(
  input: {
    id?: string;
    book_id: string;
    page_number: number;
    quote_text: string;
    color: BookHighlightColor;
    note_text: string;
  },
  userId?: string | null
): BookHighlightRecord {
  const now = new Date().toISOString();
  const all = listBookHighlights();
  const existing = input.id ? all.find((h) => h.id === input.id) : null;
  const record: BookHighlightRecord = {
    id: existing?.id ?? crypto.randomUUID(),
    book_id: input.book_id,
    page_number: Math.max(1, input.page_number),
    quote_text: input.quote_text.trim().slice(0, 2000),
    color: input.color,
    note_text: input.note_text.trim(),
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  const next = existing
    ? all.map((h) => (h.id === record.id ? record : h))
    : [record, ...all];
  writeJson(HIGHLIGHTS_KEY, next);

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(input.book_id)) {
    void supabase.from('book_highlights').upsert({
      id: record.id,
      user_id: userId,
      book_id: record.book_id,
      page_number: record.page_number,
      quote_text: record.quote_text,
      color: record.color,
      note_text: record.note_text,
      updated_at: record.updated_at,
    });
  }
  emitChange();
  return record;
}

export function deleteBookHighlight(id: string, userId?: string | null): void {
  const next = listBookHighlights().filter((h) => h.id !== id);
  writeJson(HIGHLIGHTS_KEY, next);
  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(id)) {
    void supabase.from('book_highlights').delete().eq('id', id).eq('user_id', userId);
  }
  emitChange();
}

// ----------------------------------------------------------------------------
// Ratings, Reviews & Moderation Reports (LIB-COM-01, LIB-COM-02)
// ----------------------------------------------------------------------------
export function listBookReviews(bookId: string): BookReviewRecord[] {
  const all = readJson<BookReviewRecord[]>(REVIEWS_KEY, []);
  return all
    .filter((r) => r.book_id === bookId && !r.is_hidden)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

export function saveBookReview(input: {
  book_id: string;
  user_id: string;
  author_display: string;
  rating: number;
  body: string;
}): BookReviewRecord {
  const all = readJson<BookReviewRecord[]>(REVIEWS_KEY, []);
  const now = new Date().toISOString();
  const existing = all.find(
    (r) => r.book_id === input.book_id && r.user_id === input.user_id
  );
  const record: BookReviewRecord = {
    id: existing?.id ?? crypto.randomUUID(),
    book_id: input.book_id,
    user_id: input.user_id,
    author_display: input.author_display,
    rating: input.rating,
    body: input.body.trim(),
    is_hidden: false,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  const next = existing
    ? all.map((r) => (r.id === existing.id ? record : r))
    : [record, ...all];
  writeJson(REVIEWS_KEY, next);
  emitChange();
  return record;
}

export function deleteBookReview(bookId: string, userId: string): void {
  const all = readJson<BookReviewRecord[]>(REVIEWS_KEY, []);
  writeJson(
    REVIEWS_KEY,
    all.filter((r) => !(r.book_id === bookId && r.user_id === userId))
  );
  emitChange();
}

export function reportBookReview(review: BookReviewRecord, reason: string): void {
  const existing = listLocalReports();
  saveLocalReports([
    {
      id: crypto.randomUUID(),
      message_id: review.id,
      room_id: `book-review:${review.book_id}`,
      body_preview: (review.body || `${review.rating}-star review`).slice(0, 140),
      is_anonymous: false,
      reason_code: 'inappropriate',
      notes: `Book review report: ${reason}`.slice(0, 500),
      status: 'open',
      created_at: new Date().toISOString(),
    },
    ...existing,
  ]);
}

// ----------------------------------------------------------------------------
// Group Reading Schedules (LIB-COM-03)
// ----------------------------------------------------------------------------
export function listGroupReadingPlans(bookId?: string): GroupReadingPlan[] {
  const all = readJson<GroupReadingPlan[]>(GROUP_READING_KEY, []);
  return bookId ? all.filter((p) => p.book_id === bookId) : all;
}

export function saveGroupReadingPlan(plan: GroupReadingPlan): GroupReadingPlan[] {
  const current = listGroupReadingPlans();
  const idx = current.findIndex((p) => p.id === plan.id);
  const next = idx >= 0 ? current.map((p) => (p.id === plan.id ? plan : p)) : [plan, ...current];
  writeJson(GROUP_READING_KEY, next);
  emitChange();
  return next;
}

// ----------------------------------------------------------------------------
// Digital Bookstore Bag (P3 only — gated behind STORE_ENABLED)
// ----------------------------------------------------------------------------
export function getBagItems(): BagItem[] {
  return readJson<BagItem[]>(BAG_KEY, []).filter(
    (x): x is BagItem => Boolean(x && typeof x === 'object' && 'book' in x)
  );
}

function saveBagItems(items: BagItem[]): void {
  writeJson(BAG_KEY, items);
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
// Offline PDF Download w/ Progress & Cancel + Usage (LIB-OFF-01..03)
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

export async function getOfflineLibraryUsage(): Promise<{
  totalBytes: number;
  count: number;
  byBook: Record<string, number>;
}> {
  try {
    const rows = await localDb.reading_cache.toArray();
    let totalBytes = 0;
    const byBook: Record<string, number> = {};
    for (const row of rows) {
      const id = row.book_id.startsWith('enc:') ? row.book_id.slice(4) : row.book_id;
      const size = row.blob?.size ?? 0;
      totalBytes += size;
      byBook[id] = size;
    }
    return { totalBytes, count: rows.length, byBook };
  } catch {
    return { totalBytes: 0, count: 0, byBook: {} };
  }
}

export async function downloadFreeBookWithProgress(
  book: BookSummary,
  options: {
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number) => void;
  } = {}
): Promise<{ ok: boolean; error?: string }> {
  if (!book.pdf_url) {
    return { ok: false, error: 'Offline download is available once the full PDF file is published.' };
  }
  try {
    const res = await fetch(book.pdf_url, { signal: options.signal });
    if (!res.ok) return { ok: false, error: `Download failed (${res.status}).` };
    const total = Number(res.headers.get('content-length') ?? book.file_size_bytes ?? 0);
    if (!res.body) {
      const blob = await res.blob();
      await localDb.reading_cache.put({
        book_id: book.id,
        blob,
        cached_at: new Date().toISOString(),
      });
      emitChange();
      return { ok: true };
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        options.onProgress?.(loaded, total || loaded);
      }
    }
    const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
    await localDb.reading_cache.put({
      book_id: book.id,
      blob,
      cached_at: new Date().toISOString(),
    });
    emitChange();
    return { ok: true };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return { ok: false, error: 'Download cancelled.' };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Download failed.' };
  }
}

export async function removeOfflineBook(bookId: string): Promise<void> {
  await localDb.reading_cache.delete(bookId);
  await localDb.reading_cache.delete(`enc:${bookId}`);
  emitChange();
}

// ----------------------------------------------------------------------------
// External Open Library public discovery (optional read-only metadata)
// ----------------------------------------------------------------------------
const discoveryCache = new Map<string, { ts: number; books: OpenLibraryDiscoveryBook[] }>();
const CACHE_TTL_MS = 5 * 60_000;

export async function searchOpenLibraryCatalog(
  query: string,
  signal?: AbortSignal
): Promise<{ books: OpenLibraryDiscoveryBook[]; error: string | null }> {
  const clean = query.trim();
  if (!clean) return { books: [], error: null };
  const key = clean.toLowerCase();
  const cached = discoveryCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { books: cached.books, error: null };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      books: [],
      error: 'You are offline. External discovery requires a connection; downloaded books stay ready.',
    };
  }
  try {
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(clean)}&limit=18&fields=key,title,author_name,cover_i,first_publish_year,subject`;
    const res = await fetch(url, { signal });
    if (!res.ok) return { books: [], error: `Could not reach Open Library (${res.status}).` };
    const books = parseOpenLibraryDocs(await res.json());
    discoveryCache.set(key, { ts: Date.now(), books });
    return { books, error: null };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return { books: [], error: null };
    return {
      books: [],
      error: 'Unable to reach Open Library right now.',
    };
  }
}
