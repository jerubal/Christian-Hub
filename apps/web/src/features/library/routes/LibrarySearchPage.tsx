import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Compass, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  LIBRARY_PAGE_SIZE,
  buildLibrarySearchParams,
  canAccessFullBook,
  parseLibrarySearchParams,
  searchAndFilterLibraryBooks,
  type BookSummary,
  type LibrarySearchParams,
  type OpenLibraryDiscoveryBook,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { loadActiveEntitlements } from '../../../lib/library-store';
import { BookCard } from '../components/BookCard';
import { BookCover } from '../components/BookCover';
import {
  LibraryErrorState,
  LibraryNoResults,
  LibraryOfflineBanner,
  LibrarySkeleton,
} from '../components/LibraryStates';
import {
  LIBRARY_STATE_CHANGED,
  STORE_ENABLED,
  addToBookBag,
  getBagItems,
  getLibraryCatalog,
  getReadingProgress,
  getWishlistIds,
  listOfflineBookIds,
  searchOpenLibraryCatalog,
  toggleWishlistBook,
} from '../data/library-repository';

/**
 * Library Search & Filters (`/library/search`) — SRS §3, §4.1 & §6.1:
 * - URL-synced search, filters & sort (LIB-DIS-07)
 * - Typo-tolerant search across title/author/topic/description (LIB-DIS-04)
 * - Filter by category, author, language, access type, related Bible book (LIB-DIS-05, 09)
 * - Sort by relevance, newest, title (LIB-DIS-06)
 * - Paginated in pages of 24 (LIB-DIS-08)
 * - Phone: bottom sheet filters; Desktop: left filter side panel (§6.1)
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Local input mirrored cleanly to URL query param
  const [queryDraft, setQueryDraft] = useState(parsed.q);
  const [extOpen, setExtOpen] = useState(false);
  const [extBooks, setExtBooks] = useState<OpenLibraryDiscoveryBook[]>([]);
  const [extLoading, setExtLoading] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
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

  // 250ms debounce pushing query into URL
  useEffect(() => {
    if (queryDraft === parsed.q) return;
    const timer = window.setTimeout(() => updateParams({ q: queryDraft }), 250);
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

  const facets = useMemo(() => {
    const categories = Array.from(new Set(books.map((b) => b.category))).sort();
    const authors = Array.from(new Set(books.map((b) => b.author))).sort();
    const languages = Array.from(new Set(books.map((b) => b.language))).sort();
    const bibleBooks = Array.from(
      new Set(books.flatMap((b) => b.related_bible_books ?? []))
    ).sort();
    return { categories, authors, languages, bibleBooks };
  }, [books]);

  const result = useMemo(
    () => searchAndFilterLibraryBooks(books, parsed, entitlements, LIBRARY_PAGE_SIZE),
    [books, parsed, entitlements]
  );

  const clearAll = () => {
    setQueryDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const runOpenLibrarySearch = async () => {
    const q = (parsed.q || 'Christian prayer').trim();
    setExtOpen(true);
    setExtLoading(true);
    setExtError(null);
    const res = await searchOpenLibraryCatalog(q);
    setExtBooks(res.books);
    setExtError(res.error);
    setExtLoading(false);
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
          <option value="free">Free classics</option>
          {STORE_ENABLED && <option value="paid">Bookstore (Paid)</option>}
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
        className="min-h-[40px] w-full rounded-full border border-border font-semibold text-secondary hover:border-accent hover:text-primary"
      >
        Reset filters
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/library" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
        </Link>
        <span className="text-xs text-secondary tabular-nums">
          {result.total} book{result.total === 1 ? '' : 's'}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-secondary" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
            placeholder="Search title, author, topic, or Amharic (e.g. ሰላም)…"
            className="min-h-[44px] w-full rounded-full border border-border bg-surface pl-10 pr-10 text-sm text-primary placeholder:text-secondary/70"
          />
          {queryDraft && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQueryDraft('');
                updateParams({ q: '' });
              }}
              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-secondary hover:bg-elevated"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary lg:hidden"
        >
          <SlidersHorizontal className="h-4 w-4 text-accent" /> Filters
        </button>
      </div>

      {isOffline && <LibraryOfflineBanner />}

      <div className="lg:grid lg:grid-cols-[230px,1fr] lg:items-start lg:gap-6">
        {/* Desktop Filter Side Panel (§6.1) */}
        <aside className="hidden rounded-3xl border border-border bg-surface p-4 lg:sticky lg:top-20 lg:block">
          <h3 className="mb-3 text-sm font-bold text-primary">Filters</h3>
          {filterControls}
        </aside>

        <div className="min-w-0 space-y-6">
          {loading && <LibrarySkeleton />}
          {!loading && error && <LibraryErrorState message={error} onRetry={() => void reload()} />}
          {!loading && !error && result.items.length === 0 && (
            <LibraryNoResults query={parsed.q} onClear={clearAll} />
          )}

          {!loading && !error && result.items.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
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
                        showToast(res.saved ? `Added "${book.title}" to Want to read` : 'Removed from shelf');
                      }}
                      onPrimaryAction={() => {
                        if (accessible) navigate(`/library/${encodeURIComponent(book.id)}/read`);
                        else if (!STORE_ENABLED || inBag) navigate(`/library/${encodeURIComponent(book.id)}`);
                        else {
                          const res = addToBookBag(book);
                          setBagIds(res.items.map((it) => it.book.id));
                          showToast(`Added "${book.title}" to your bag`);
                        }
                      }}
                    />
                  );
                })}
              </div>

              {/* Pagination (24 per page — LIB-DIS-08) */}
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

          {/* Optional External Open Library Discovery (secondary reference) */}
          <section className="space-y-3 rounded-3xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-primary">
                  <Compass className="h-4 w-4 text-accent" /> Looking for more reading ideas?
                </h3>
                <p className="text-[11px] text-secondary">
                  Search external metadata on Open Library. In-app reading depends on licensing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void runOpenLibrarySearch()}
                className="min-h-[40px] rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                {extOpen ? 'Refresh' : 'Search Open Library'}
              </button>
            </div>

            {extLoading && (
              <div role="status" className="flex items-center gap-2 py-4 text-xs text-secondary">
                <Loader2 className="h-4 w-4 animate-spin text-accent" /> Searching Open Library…
              </div>
            )}
            {!extLoading && extError && (
              <p role="alert" className="text-xs text-warning">{extError}</p>
            )}
            {!extLoading && extOpen && !extError && extBooks.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {extBooks.slice(0, 8).map((item) => (
                  <article key={item.key} className="flex flex-col gap-2 rounded-2xl border border-border bg-canvas p-3">
                    <BookCover
                      title={item.title}
                      author={item.author}
                      publishYear={item.publish_year}
                      coverUrl={item.cover_url}
                      theme="steel"
                    />
                    <p className="line-clamp-2 text-xs font-bold text-primary">{item.title}</p>
                    <p className="truncate text-[11px] text-secondary">{item.author}</p>
                    <a
                      href={`https://openlibrary.org${item.key}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto text-[11px] font-semibold text-accent hover:underline"
                    >
                      Open Library →
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Phone Filter Bottom Sheet (§6.1) */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end bg-black/60 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileFiltersOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter books"
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-border bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-primary">Filter &amp; Sort</h3>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterControls}
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-44 right-4 z-[60] rounded-full border border-border bg-elevated px-4 py-2.5 text-xs font-medium text-primary shadow-xl lg:bottom-28"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
