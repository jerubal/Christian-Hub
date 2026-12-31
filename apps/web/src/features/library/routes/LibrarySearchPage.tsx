import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  LIBRARY_PAGE_SIZE,
  buildLibrarySearchParams,
  canAccessFullBook,
  parseLibrarySearchParams,
  searchAndFilterLibraryBooks,
  type BookSummary,
  type LibrarySearchParams,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { loadActiveEntitlements } from '../../../lib/library-store';
import { BookCard } from '../components/BookCard';
import { FilterSheet } from '../components/FilterSheet';
import {
  LibraryErrorState,
  LibraryNoResults,
  LibraryOfflineBanner,
  LibrarySkeleton,
} from '../components/LibraryStates';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import {
  LIBRARY_STATE_CHANGED,
  STORE_ENABLED,
  clearLibraryRecentSearches,
  getBagItems,
  getLibraryCatalog,
  getLibraryRecentSearches,
  getReadingProgress,
  getWishlistIds,
  listOfflineBookIds,
  pushLibraryRecentSearch,
  searchOpenLibraryBooks,
  toggleWishlistBook,
} from '../data/library-repository';

const TOPIC_CHIPS = [
  'New to faith',
  'Prayer',
  'Marriage and family',
  'Classics',
  'Grace',
  'Psalms',
  'Wisdom',
  'Biography',
];

/**
 * Reading Room Search (`/library/search`) — SRS §4.1, §6.1, §14.4:
 * - Opens with recent searches and need-based topic chips.
 * - Searches built-in classics AND live Open Library metadata together in ONE unified grid.
 * - URL-synced query/filters/sort; bottom sheet filters on phone, side panel on desktop.
 */
export function LibrarySearchPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = useMemo(() => parseLibrarySearchParams(searchParams), [searchParams]);

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getWishlistIds());
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [bagIds, setBagIds] = useState<string[]>(() => getBagItems().map((i) => i.book.id));
  const [recents, setRecents] = useState<string[]>(() => getLibraryRecentSearches());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [queryDraft, setQueryDraft] = useState(parsed.q);
  const [olResults, setOlResults] = useState<BookSummary[]>([]);
  const [olLoading, setOlLoading] = useState(false);
  const [olError, setOlError] = useState<string | null>(null);
  const olAbortRef = useRef<AbortController | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  const updateParams = useCallback(
    (patch: Partial<LibrarySearchParams>) => {
      const next = { ...parsed, ...patch };
      if (!('page' in patch)) next.page = 1;
      setSearchParams(buildLibrarySearchParams(next), { replace: true });
    },
    [parsed, setSearchParams]
  );

  useEffect(() => {
    setQueryDraft(parsed.q);
  }, [parsed.q]);

  // Debounce pushing query into URL and recording recent search
  useEffect(() => {
    if (queryDraft === parsed.q) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: queryDraft });
      if (queryDraft.trim().length >= 2) {
        setRecents(pushLibraryRecentSearch(queryDraft));
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryDraft, parsed.q, updateParams]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, entRes, offSet] = await Promise.all([
        getLibraryCatalog(),
        loadActiveEntitlements(authUser?.id),
        listOfflineBookIds(),
      ]);
      setBooks(catRes.books);
      setEntitlements(entRes);
      setOfflineIds(offSet);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load catalog.');
    } finally {
      setLoading(false);
    }
  }, [authUser?.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const listener = () => {
      setWishlistIds(getWishlistIds());
      setBagIds(getBagItems().map((i) => i.book.id));
      void listOfflineBookIds().then(setOfflineIds);
    };
    window.addEventListener(LIBRARY_STATE_CHANGED, listener);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, listener);
  }, []);

  // Unified live Open Library query merged seamlessly into results
  useEffect(() => {
    olAbortRef.current?.abort();
    const ctrl = new AbortController();
    olAbortRef.current = ctrl;
    const effectiveQuery = parsed.q.trim() || 'christian devotion prayer';
    setOlLoading(true);
    setOlError(null);
    void searchOpenLibraryBooks(effectiveQuery, {
      limit: 18,
      signal: ctrl.signal,
    }).then((res) => {
      if (ctrl.signal.aborted) return;
      setOlResults(res.books);
      setOlError(res.error);
      setOlLoading(false);
    });
    return () => ctrl.abort();
  }, [parsed.q]);

  const combinedBooks = useMemo(() => {
    const map = new Map<string, BookSummary>();
    for (const b of books) map.set(b.id, b);
    for (const b of olResults) map.set(b.id, b);
    return Array.from(map.values());
  }, [books, olResults]);

  const facets = useMemo(() => {
    const categories = Array.from(new Set(combinedBooks.map((b) => b.category))).sort();
    const authors = Array.from(new Set(combinedBooks.map((b) => b.author))).sort();
    const languages = Array.from(new Set(combinedBooks.map((b) => b.language))).sort();
    const bibleBooks = Array.from(
      new Set(combinedBooks.flatMap((b) => b.related_bible_books ?? []))
    ).sort();
    return { categories, authors, languages, bibleBooks };
  }, [combinedBooks]);

  const result = useMemo(
    () => searchAndFilterLibraryBooks(combinedBooks, parsed, entitlements, LIBRARY_PAGE_SIZE),
    [combinedBooks, parsed, entitlements]
  );

  const clearAll = () => {
    setQueryDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const applyTopic = (topic: string) => {
    setQueryDraft(topic);
    setRecents(pushLibraryRecentSearch(topic));
    updateParams({ q: topic });
  };

  const filterControls = (
    <div className="space-y-4 text-xs">
      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Category</span>
        <select
          value={parsed.category}
          onChange={(e) => updateParams({ category: e.target.value })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="all">All categories</option>
          {facets.categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Author</span>
        <select
          value={parsed.author}
          onChange={(e) => updateParams({ author: e.target.value })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="all">All authors</option>
          {facets.authors.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Language</span>
        <select
          value={parsed.language}
          onChange={(e) => updateParams({ language: e.target.value })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="all">Any language</option>
          {facets.languages.map((lang) => (
            <option key={lang} value={lang}>
              {lang === 'en' ? 'English' : lang === 'am' ? 'አማርኛ (Amharic)' : lang.toUpperCase()}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Access</span>
        <select
          value={parsed.access}
          onChange={(e) => updateParams({ access: e.target.value as LibrarySearchParams['access'] })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="all">All books</option>
          <option value="free">Free</option>
          {STORE_ENABLED && <option value="paid">Paid</option>}
          <option value="owned">Owned</option>
        </select>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Related Bible book</span>
        <select
          value={parsed.bibleBook}
          onChange={(e) => updateParams({ bibleBook: e.target.value })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="all">Any Bible book</option>
          {facets.bibleBooks.map((bb) => (
            <option key={bb} value={bb}>{bb}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="font-semibold text-secondary">Sort by</span>
        <select
          value={parsed.sort}
          onChange={(e) => updateParams({ sort: e.target.value as LibrarySearchParams['sort'] })}
          className="w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-primary"
        >
          <option value="relevance">Relevance</option>
          <option value="newest">Newest first</option>
          <option value="title">Title A–Z</option>
        </select>
      </label>

      <button
        type="button"
        onClick={() => {
          clearAll();
          setMobileFiltersOpen(false);
        }}
        className="min-h-[44px] w-full rounded-full border border-border font-semibold text-secondary hover:border-accent hover:text-primary"
      >
        Reset filters
      </button>
    </div>
  );

  return (
    <ReadingRoomShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/library" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Library
          </Link>
          <span className="text-xs text-secondary tabular-nums">
            {result.total} book{result.total === 1 ? '' : 's'}
          </span>
        </div>

        {/* Search Bar + Filter Toggle */}
        <div className="flex items-center gap-2">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-secondary" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={queryDraft}
              onChange={(e) => setQueryDraft(e.target.value)}
              placeholder="Search title, author, topic, or Amharic (e.g. ሰላም)…"
              className="min-h-[48px] w-full rounded-full border border-border bg-surface pl-11 pr-10 text-sm text-primary placeholder:text-secondary/70"
            />
            {queryDraft && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQueryDraft('');
                  updateParams({ q: '' });
                }}
                className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-secondary hover:bg-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary lg:hidden"
          >
            <SlidersHorizontal className="h-4 w-4 text-accent" /> Filters
          </button>
        </div>

        {/* Recent Searches & Topic Chips (§14.4) */}
        {!parsed.q.trim() && (
          <div className="space-y-4">
            {recents.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-secondary">
                    <Clock className="h-3.5 w-3.5" /> Recent searches
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearLibraryRecentSearches();
                      setRecents([]);
                    }}
                    className="font-semibold text-accent hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recents.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => applyTopic(term)}
                      className="min-h-[38px] rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-primary hover:border-accent"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-secondary">
                Topics
              </h3>
              <div className="flex flex-wrap gap-2">
                {TOPIC_CHIPS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => applyTopic(topic)}
                    className="min-h-[38px] rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent hover:text-accent"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {isOffline && <LibraryOfflineBanner />}

        <div className="lg:grid lg:grid-cols-[224px,1fr] lg:items-start lg:gap-7">
          {/* Desktop filter side panel (§6.1) */}
          <aside className="hidden rounded-2xl border border-border bg-surface p-4 lg:sticky lg:top-20 lg:block">
            <h3 className="mb-3 font-serif text-sm font-bold text-primary">Filters</h3>
            {filterControls}
          </aside>

          <div className="min-w-0 space-y-5">
            {loading && <LibrarySkeleton />}
            {!loading && error && <LibraryErrorState message={error} onRetry={() => void reload()} />}
            {!loading && !error && result.items.length === 0 && (
              <LibraryNoResults query={parsed.q} onClear={clearAll} />
            )}

            {!loading && !error && result.items.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {result.items.map((book) => {
                    const owned = entitlements.has(book.id);
                    const accessible = canAccessFullBook(book.is_free, entitlements, book.id);
                    const inBag = bagIds.includes(book.id);
                    return (
                      <BookCard
                        key={book.id}
                        book={book}
                        owned={owned}
                        saved={wishlistIds.includes(book.id)}
                        offline={offlineIds.has(book.id)}
                        inBag={inBag}
                        storeEnabled={STORE_ENABLED}
                        lastReadPage={getReadingProgress(book.id).last_read_page}
                        onToggleSave={() => {
                          const res = toggleWishlistBook(book.id);
                          setWishlistIds(res.ids);
                          showToast(
                            res.saved
                              ? `Saved “${book.title}” to Want to read`
                              : 'Removed from shelf'
                          );
                        }}
                        onPrimaryAction={() =>
                          book.source_kind === 'openlibrary' || !accessible
                            ? navigate(`/library/${encodeURIComponent(book.id)}`)
                            : navigate(`/library/${encodeURIComponent(book.id)}/read`)
                        }
                      />
                    );
                  })}
                </div>

                {result.totalPages > 1 && (
                  <nav aria-label="Search pagination" className="flex items-center justify-center gap-3 pt-2 text-xs">
                    <button
                      type="button"
                      disabled={result.page <= 1}
                      onClick={() => updateParams({ page: result.page - 1 })}
                      className="min-h-[44px] rounded-full border border-border bg-surface px-4 font-semibold disabled:opacity-35"
                    >
                      Previous
                    </button>
                    <span className="tabular-nums text-secondary">
                      Page {result.page} of {result.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={result.page >= result.totalPages}
                      onClick={() => updateParams({ page: result.page + 1 })}
                      className="min-h-[44px] rounded-full border border-border bg-surface px-4 font-semibold disabled:opacity-35"
                    >
                      Next
                    </button>
                  </nav>
                )}
              </>
            )}

            {olLoading && (
              <div role="status" className="flex items-center gap-2 text-xs text-secondary">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                Searching Open Library catalog…
              </div>
            )}
            {!olLoading && olError && (
              <p role="status" className="text-xs text-secondary">{olError}</p>
            )}
          </div>
        </div>
      </div>

      <FilterSheet open={mobileFiltersOpen} onClose={() => setMobileFiltersOpen(false)}>
        {filterControls}
      </FilterSheet>

      {toast && (
        <div
          role="status"
          className="fixed bottom-44 right-4 z-[60] rounded-full border border-border bg-elevated px-4 py-2.5 text-xs font-medium text-primary shadow-xl lg:bottom-28"
        >
          {toast}
        </div>
      )}
    </ReadingRoomShell>
  );
}
