import type { BookSummary } from './community';

export const LIBRARY_PAGE_SIZE = 24;
export const MAX_BOOK_PDF_BYTES = 50 * 1024 * 1024; // 50 MB proposed limit
export const MAX_BOOK_COVER_BYTES = 5 * 1024 * 1024; // 5 MB proposed limit
export const MAX_BOOK_REVIEW_CHARS = 2000;

export type ShelfStatus = 'want_to_read' | 'reading' | 'finished' | 'purchased';
export type BookHighlightColor = 'yellow' | 'sky' | 'green' | 'rose';
export type LibraryAccessFilter = 'all' | 'free' | 'paid' | 'owned';
export type LibrarySortOption = 'relevance' | 'newest' | 'title';

export interface BookCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  display_order: number;
  book_ids: string[];
  is_published: boolean;
}

export interface BookHighlightRecord {
  id: string;
  book_id: string;
  page_number: number;
  quote_text: string;
  color: BookHighlightColor;
  note_text: string;
  created_at: string;
  updated_at: string;
}

export interface BookReviewRecord {
  id: string;
  book_id: string;
  user_id: string;
  author_display: string;
  rating: number;
  body: string;
  is_hidden?: boolean;
  created_at: string;
  updated_at: string;
}

export interface GroupReadingPlan {
  id: string;
  group_id: string;
  group_name: string;
  book_id: string;
  title: string;
  start_date: string;
  target_date: string;
  milestones: Array<{ label: string; target_page: number; due_date: string }>;
}

export interface BookAuditEntry {
  id: string;
  book_id: string;
  book_title: string;
  actor_display: string;
  action: 'created' | 'updated' | 'published' | 'unpublished' | 'price_changed' | 'shelf_updated';
  summary: string;
  created_at: string;
}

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

export interface LibrarySearchParams {
  q: string;
  category: string;
  author: string;
  language: string;
  access: LibraryAccessFilter;
  bibleBook: string;
  sort: LibrarySortOption;
  page: number;
}

export interface LibrarySearchResult {
  items: BookSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ReadingProgressSnapshot {
  book_id: string;
  last_read_page: number;
  bookmarks: number[];
  updated_at: string;
}

/**
 * LIB-STO-06: Store defaults to disabled for the free-first P1 launch.
 * Returns true only when explicitly enabled via environment flag.
 */
export function isStoreEnabled(envFlag?: string | boolean): boolean {
  if (envFlag === true) return true;
  if (typeof envFlag === 'string') return envFlag.trim().toLowerCase() === 'true';
  return false;
}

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

/**
 * Library SRS §13.1: Approximate reading time estimate (~1 minute per page).
 * Returns null when page count is missing or zero so callers hide it honestly.
 */
export function estimateReadingTimeLabel(pageCount: number): string | null {
  if (!Number.isFinite(pageCount) || pageCount <= 0) return null;
  const mins = Math.max(1, Math.round(pageCount * 1.0));
  if (mins < 60) return `about ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs === 1) return 'about 1 hour';
  return `about ${hrs} hours`;
}

/**
 * LIB-PER-03: Merge offline and synced reading progress safely.
 * Keeps the page with the newest timestamp and unions bookmarks without losing offline additions.
 */
export function mergeReadingProgress(
  local: ReadingProgressSnapshot | null | undefined,
  remote: ReadingProgressSnapshot | null | undefined
): ReadingProgressSnapshot | null {
  if (!local && !remote) return null;
  if (local && !remote) return { ...local, bookmarks: [...new Set(local.bookmarks)].sort((a, b) => a - b) };
  if (!local && remote) return { ...remote, bookmarks: [...new Set(remote.bookmarks)].sort((a, b) => a - b) };

  const localTs = Date.parse(local!.updated_at) || 0;
  const remoteTs = Date.parse(remote!.updated_at) || 0;
  const newest = remoteTs > localTs ? remote! : local!;
  const mergedBookmarks = Array.from(
    new Set([...local!.bookmarks, ...remote!.bookmarks].filter((p) => Number.isInteger(p) && p >= 1))
  ).sort((a, b) => a - b);

  return {
    book_id: newest.book_id,
    last_read_page: Math.max(1, newest.last_read_page),
    bookmarks: mergedBookmarks,
    updated_at: newest.updated_at,
  };
}

function damerauAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else if (i + 1 < a.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2;
        j += 2;
      } else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

function scoreBookQuery(book: BookSummary, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const titleNorm = book.title.normalize('NFC').toLowerCase();
  const authorNorm = book.author.normalize('NFC').toLowerCase();
  const topicsNorm = (book.topics ?? []).join(' ').normalize('NFC').toLowerCase();
  const descNorm = `${book.category} ${book.description} ${(book.related_bible_books ?? []).join(' ')}`
    .normalize('NFC')
    .toLowerCase();
  const allWords = `${titleNorm} ${authorNorm} ${topicsNorm} ${descNorm}`.split(/[\s,.;:!?()\-/'"]+/u);

  let score = 0;
  for (const tok of tokens) {
    if (titleNorm.includes(tok)) {
      score += 5;
    } else if (authorNorm.includes(tok)) {
      score += 4;
    } else if (topicsNorm.includes(tok)) {
      score += 3;
    } else if (descNorm.includes(tok)) {
      score += 2;
    } else if (tok.length >= 4 && allWords.some((w) => w.length >= 3 && damerauAtMostOne(w, tok))) {
      score += 1;
    } else {
      return 0;
    }
  }
  return score;
}

/**
 * LIB-DIS-04..09: Typo-tolerant search across title, author, topic, description & Bible books,
 * with filtering, sorting (relevance / newest / title), and 24-item pagination.
 */
export function searchAndFilterLibraryBooks(
  books: readonly BookSummary[],
  params: Partial<LibrarySearchParams>,
  ownedIds: ReadonlySet<string> = new Set(),
  pageSize = LIBRARY_PAGE_SIZE
): LibrarySearchResult {
  const q = (params.q ?? '').normalize('NFC').toLowerCase().trim();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const category = params.category ?? 'all';
  const author = params.author ?? 'all';
  const language = params.language ?? 'all';
  const access = params.access ?? 'all';
  const bibleBook = (params.bibleBook ?? 'all').toUpperCase();
  const sort = params.sort ?? 'relevance';
  const safeSize = Math.max(1, pageSize);

  const scored: Array<{ book: BookSummary; score: number }> = [];
  for (const b of books) {
    if (b.is_published === false) continue;
    if (category !== 'all' && b.category !== category) continue;
    if (author !== 'all' && b.author !== author) continue;
    if (language !== 'all' && b.language !== language) continue;
    if (access === 'free' && !b.is_free) continue;
    if (access === 'paid' && b.is_free) continue;
    if (access === 'owned' && !ownedIds.has(b.id)) continue;
    if (
      bibleBook !== 'ALL' &&
      !(b.related_bible_books ?? []).some((rb) => rb.toUpperCase() === bibleBook)
    ) {
      continue;
    }
    const score = scoreBookQuery(b, tokens);
    if (score > 0) scored.push({ book: b, score });
  }

  scored.sort((a, b) => {
    if (sort === 'title') return a.book.title.localeCompare(b.book.title);
    if (sort === 'newest') {
      const ya = Number.parseInt(a.book.publish_year ?? '0', 10) || 0;
      const yb = Number.parseInt(b.book.publish_year ?? '0', 10) || 0;
      return yb - ya || a.book.title.localeCompare(b.book.title);
    }
    return b.score - a.score || a.book.title.localeCompare(b.book.title);
  });

  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(params.page ?? 1) || 1));
  const start = (page - 1) * safeSize;
  return {
    items: scored.slice(start, start + safeSize).map((x) => x.book),
    total,
    page,
    pageSize: safeSize,
    totalPages,
  };
}

export function parseLibrarySearchParams(sp: URLSearchParams): LibrarySearchParams {
  const accessRaw = sp.get('access');
  const access: LibraryAccessFilter =
    accessRaw === 'free' || accessRaw === 'paid' || accessRaw === 'owned' ? accessRaw : 'all';
  const sortRaw = sp.get('sort');
  const sort: LibrarySortOption =
    sortRaw === 'newest' || sortRaw === 'title' ? sortRaw : 'relevance';
  return {
    q: sp.get('q') ?? '',
    category: sp.get('category') ?? 'all',
    author: sp.get('author') ?? 'all',
    language: sp.get('lang') ?? 'all',
    access,
    bibleBook: sp.get('bible') ?? 'all',
    sort,
    page: Math.max(1, Number.parseInt(sp.get('page') ?? '1', 10) || 1),
  };
}

export function buildLibrarySearchParams(params: Partial<LibrarySearchParams>): URLSearchParams {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.author && params.author !== 'all') sp.set('author', params.author);
  if (params.language && params.language !== 'all') sp.set('lang', params.language);
  if (params.access && params.access !== 'all') sp.set('access', params.access);
  if (params.bibleBook && params.bibleBook !== 'all') sp.set('bible', params.bibleBook);
  if (params.sort && params.sort !== 'relevance') sp.set('sort', params.sort);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  return sp;
}

export function filterAndSortBooks(
  books: readonly BookSummary[],
  options: BookFilterOptions
): BookSummary[] {
  const res = searchAndFilterLibraryBooks(
    books,
    {
      q: options.query,
      category: options.category ?? 'all',
      access: options.tier === 'free' ? 'free' : options.tier === 'paid' ? 'paid' : 'all',
      sort: options.sort === 'alpha' ? 'title' : options.sort === 'newest' ? 'newest' : 'relevance',
    },
    new Set(),
    Math.max(1, books.length)
  );
  return res.items;
}

/**
 * LIB-COM-01: Validate rating (1–5) and optional review body.
 */
export function validateBookReview(
  rating: number,
  body: string
): { valid: boolean; error: string | null } {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { valid: false, error: 'Please select a star rating from 1 to 5.' };
  }
  if (body.trim().length > MAX_BOOK_REVIEW_CHARS) {
    return { valid: false, error: `Review must be ${MAX_BOOK_REVIEW_CHARS} characters or fewer.` };
  }
  return { valid: true, error: null };
}

/**
 * LIB-ADM-02 & §5.3: Block publishing any book without required rights/attribution fields.
 */
export function validateBookForPublish(draft: {
  title?: string;
  author?: string;
  category?: string;
  license_type?: string | null;
  attribution?: string | null;
  is_free?: boolean;
  price_cents?: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!draft.title || draft.title.trim().length < 2) errors.push('Title is required.');
  if (!draft.author || draft.author.trim().length < 2) errors.push('Author is required.');
  if (!draft.category || draft.category.trim().length < 2) errors.push('Category is required.');
  if (!draft.license_type) errors.push('License type is required before publishing.');
  if (!draft.attribution || draft.attribution.trim().length < 3) {
    errors.push('Source or publisher attribution is required before publishing.');
  }
  if (draft.is_free === false && (!draft.price_cents || draft.price_cents <= 0)) {
    errors.push('Paid books must specify a price greater than zero.');
  }
  return { valid: errors.length === 0, errors };
}

export interface OpenLibraryWorkDetail {
  description: string | null;
  subjects: string[];
  subtitle: string | null;
  first_publish_date: string | null;
  excerpts: string[];
}

const OL_LANG_MAP: Readonly<Record<string, string>> = {
  eng: 'en',
  amh: 'am',
  fra: 'fr',
  deu: 'de',
  spa: 'es',
  lat: 'la',
  grc: 'el',
  heb: 'he',
};

function olThemeForKey(key: string): NonNullable<BookSummary['cover_theme']> {
  const themes: Array<NonNullable<BookSummary['cover_theme']>> = [
    'midnight',
    'slate',
    'forest',
    'sepia',
    'burgundy',
    'steel',
  ];
  let sum = 0;
  for (let i = 0; i < key.length; i += 1) sum += key.charCodeAt(i);
  return themes[sum % themes.length] ?? 'slate';
}

export function extractOpenLibraryWorkId(key: string): string | null {
  if (!key.startsWith('/works/')) return null;
  const id = key.slice('/works/'.length).replace(/[^A-Za-z0-9_-]/g, '');
  return id || null;
}

/**
 * Maps an Open Library search document into an internal BookSummary carrying all
 * available metadata (authors, cover, year, median pages, editions, publisher, ISBN,
 * ratings, subjects, language, and ebook availability).
 */
export function parseOpenLibraryBooks(
  payload: unknown,
  fallbackCategory = 'Christian Library'
): BookSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const docs = (payload as { docs?: unknown }).docs;
  if (!Array.isArray(docs)) return [];

  const results: BookSummary[] = [];
  for (const raw of docs) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const key = typeof rec.key === 'string' ? rec.key : '';
    const workId = extractOpenLibraryWorkId(key);
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!workId || !title) continue;

    const allAuthors = Array.isArray(rec.author_name)
      ? rec.author_name.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      : [];
    const author = allAuthors.length > 0 ? allAuthors.join(', ') : 'Unknown author';

    const coverId =
      typeof rec.cover_i === 'number' && Number.isInteger(rec.cover_i) && rec.cover_i > 0
        ? rec.cover_i
        : null;
    const cover_url = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null;

    const publish_year =
      typeof rec.first_publish_year === 'number' && Number.isInteger(rec.first_publish_year)
        ? String(rec.first_publish_year)
        : null;

    const page_count =
      typeof rec.number_of_pages_median === 'number' && rec.number_of_pages_median > 0
        ? Math.round(rec.number_of_pages_median)
        : 0;

    const subjects = Array.isArray(rec.subject)
      ? rec.subject
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .slice(0, 12)
      : [];

    const rawLangs = Array.isArray(rec.language) ? rec.language : [];
    const firstLang = typeof rawLangs[0] === 'string' ? rawLangs[0].toLowerCase() : 'eng';
    const language = OL_LANG_MAP[firstLang] ?? (firstLang.length === 2 ? firstLang : 'en');

    const edition_count =
      typeof rec.edition_count === 'number' && rec.edition_count > 0
        ? Math.round(rec.edition_count)
        : null;

    const publishers = Array.isArray(rec.publisher)
      ? rec.publisher.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [];
    const isbns = Array.isArray(rec.isbn)
      ? rec.isbn.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];

    const rating_average =
      typeof rec.ratings_average === 'number' &&
      Number.isFinite(rec.ratings_average) &&
      rec.ratings_average > 0
        ? Number(rec.ratings_average.toFixed(2))
        : null;
    const rating_count =
      typeof rec.ratings_count === 'number' && rec.ratings_count > 0
        ? Math.round(rec.ratings_count)
        : null;

    const ebook_access = typeof rec.ebook_access === 'string' ? rec.ebook_access : null;
    const iaList = Array.isArray(rec.ia)
      ? rec.ia.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9._-]+$/.test(x))
      : [];

    const firstSentenceRaw = Array.isArray(rec.first_sentence)
      ? rec.first_sentence.find((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : typeof rec.first_sentence === 'string'
        ? rec.first_sentence
        : undefined;

    const summaryParts: string[] = [];
    if (subjects.length > 0) summaryParts.push(`Topics: ${subjects.slice(0, 4).join(', ')}`);
    if (edition_count) summaryParts.push(`${edition_count} edition${edition_count === 1 ? '' : 's'}`);
    if (publishers[0]) summaryParts.push(`Published by ${publishers[0]}`);

    results.push({
      id: `ol-${workId}`,
      title,
      author,
      all_authors: allAuthors,
      category: fallbackCategory,
      language,
      description: firstSentenceRaw?.trim() || summaryParts.join(' · ') || 'Open Library catalog record.',
      page_count,
      has_text_layer: true,
      is_free: ebook_access === 'public' || Boolean(rec.public_scan_b),
      is_published: true,
      price_cents: 0,
      currency: 'USD',
      pdf_url: null,
      publish_year,
      cover_url,
      cover_theme: olThemeForKey(workId),
      license_type: ebook_access === 'public' ? 'public_domain' : undefined,
      attribution: 'Open Library catalog metadata (openlibrary.org)',
      topics: subjects,
      openlibrary_key: key,
      edition_count,
      publisher: publishers[0] ?? null,
      isbn: isbns[0] ?? null,
      rating_average,
      rating_count,
      ebook_access,
      ia_id: iaList[0] ?? null,
      source_kind: 'openlibrary',
    });
  }
  return results;
}

export function parseOpenLibraryWorkDetail(payload: unknown): OpenLibraryWorkDetail {
  if (!payload || typeof payload !== 'object') {
    return { description: null, subjects: [], subtitle: null, first_publish_date: null, excerpts: [] };
  }
  const rec = payload as Record<string, unknown>;
  let description: string | null = null;
  if (typeof rec.description === 'string' && rec.description.trim()) {
    description = rec.description.trim();
  } else if (
    rec.description &&
    typeof rec.description === 'object' &&
    typeof (rec.description as { value?: unknown }).value === 'string'
  ) {
    description = String((rec.description as { value: string }).value).trim();
  }

  const subjects = Array.isArray(rec.subjects)
    ? rec.subjects
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 20)
    : [];

  const subtitle = typeof rec.subtitle === 'string' && rec.subtitle.trim() ? rec.subtitle.trim() : null;
  const first_publish_date =
    typeof rec.first_publish_date === 'string' && rec.first_publish_date.trim()
      ? rec.first_publish_date.trim()
      : null;

  const excerpts: string[] = [];
  if (Array.isArray(rec.excerpts)) {
    for (const ex of rec.excerpts) {
      if (ex && typeof ex === 'object' && typeof (ex as { excerpt?: unknown }).excerpt === 'string') {
        const text = String((ex as { excerpt: string }).excerpt).trim();
        if (text) excerpts.push(text);
      }
    }
  }

  return { description, subjects, subtitle, first_publish_date, excerpts: excerpts.slice(0, 3) };
}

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

    const coverId =
      typeof rec.cover_i === 'number' && Number.isInteger(rec.cover_i) && rec.cover_i > 0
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
