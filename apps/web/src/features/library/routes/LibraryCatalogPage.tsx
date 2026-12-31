import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Compass,
  Grid2X2,
  Heart,
  List,
  Loader2,
  NotebookPen,
  Receipt,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  filterAndSortBooks,
  formatPrice,
  truncateExcerpt,
  type BagItem,
  type BookSummary,
  type OpenLibraryDiscoveryBook,
  type OrderRecord,
  type PaymentProviderName,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import {
  cleanupRevokedPaidPdfCache,
  createCheckoutOrder,
  getAllReadingProgressMap,
  getReadingProgress,
  loadActiveEntitlements,
  loadBookCatalog,
  loadMyOrders,
  startCheckoutSession,
} from '../../../lib/library-store';
import { BagDrawer } from '../components/BagDrawer';
import { BookCard, BookListRow } from '../components/BookCard';
import { BookCover } from '../components/BookCover';
import { pickDailyDevotional } from '../data/classic-books';
import {
  LIBRARY_STATE_CHANGED,
  addToBookBag,
  clearBookBag,
  getBagItems,
  getWishlistIds,
  listOfflineBookIds,
  removeFromBookBag,
  searchOpenLibraryCatalog,
  toggleWishlistBook,
} from '../data/library-repository';

type MainTab = 'classics' | 'bookstore' | 'discover' | 'my_library' | 'orders';
type ShelfFilter = 'reading' | 'saved' | 'owned' | 'offline';

const DISCOVERY_PRESETS = ['Christian devotion', 'Christian prayer', 'C. S. Lewis', 'Spurgeon', 'Psalms'];

/**
 * Rebuilt Library & Bookstore catalog matching Evening Fellowship styling and workflows
 * inspired by grace_book_store (portrait covers, wishlist/saved, Open Library discovery,
 * digital bag checkout, daily devotional highlight, and Book Detail flow).
 */
export function LibraryCatalogPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [dailyDevo] = useState(() => pickDailyDevotional());

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getWishlistIds());
  const [bagItems, setBagItems] = useState<BagItem[]>(() => getBagItems());
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [isSampleData, setIsSampleData] = useState(false);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<MainTab>('classics');
  const [shelfFilter, setShelfFilter] = useState<ShelfFilter>('saved');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<'featured' | 'alpha' | 'newest'>('featured');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');

  // Open Library Discovery state
  const [discoverQuery, setDiscoverQuery] = useState('Christian devotion');
  const [discoverBooks, setDiscoverBooks] = useState<OpenLibraryDiscoveryBook[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const discoverAbortRef = useRef<AbortController | null>(null);

  // Bag & Toast state
  const [bagOpen, setBagOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const reloadAll = useCallback(async () => {
    const [catRes, entRes, ordRes] = await Promise.all([
      loadBookCatalog(),
      loadActiveEntitlements(authUser?.id),
      loadMyOrders(authUser?.id),
    ]);
    setBooks(catRes.books);
    setIsSampleData(catRes.isSampleData);
    setEntitlements(entRes);
    setOrders(ordRes);
    if (authUser?.id && navigator.onLine && !catRes.isSampleData) {
      await cleanupRevokedPaidPdfCache(entRes);
    }
    setOfflineIds(await listOfflineBookIds());
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  useEffect(() => {
    const onChange = () => {
      setWishlistIds(getWishlistIds());
      setBagItems(getBagItems());
      void listOfflineBookIds().then(setOfflineIds);
    };
    window.addEventListener(LIBRARY_STATE_CHANGED, onChange);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, onChange);
  }, []);

  // Load Open Library discovery when user switches to Discover tab or changes query
  const runDiscoverSearch = useCallback(async (term: string) => {
    discoverAbortRef.current?.abort();
    const ctrl = new AbortController();
    discoverAbortRef.current = ctrl;
    setDiscoverLoading(true);
    setDiscoverError(null);
    const res = await searchOpenLibraryCatalog(term, ctrl.signal);
    if (!ctrl.signal.aborted) {
      setDiscoverBooks(res.books);
      setDiscoverError(res.error);
      setDiscoverLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'discover') return;
    const timer = window.setTimeout(() => {
      void runDiscoverSearch(discoverQuery);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [tab, discoverQuery, runDiscoverSearch]);

  const progressMap = getAllReadingProgressMap();

  const continueReading = useMemo(() => {
    return books
      .filter((b) => canAccessFullBook(b.is_free, entitlements, b.id) && (progressMap[b.id]?.last_read_page ?? 0) > 1)
      .sort(
        (a, b) =>
          Date.parse(progressMap[b.id]?.updated_at ?? '0') -
          Date.parse(progressMap[a.id]?.updated_at ?? '0')
      )
      .slice(0, 3);
  }, [books, entitlements, progressMap]);

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(books.map((b) => b.category))).sort()],
    [books]
  );

  const visibleBooks = useMemo(() => {
    if (tab === 'classics') {
      return filterAndSortBooks(books, { query, tier: 'free', category, sort });
    }
    if (tab === 'bookstore') {
      return filterAndSortBooks(books, { query, tier: 'paid', category, sort });
    }
    if (tab === 'my_library') {
      const subset = books.filter((b) => {
        if (shelfFilter === 'saved') return wishlistIds.includes(b.id);
        if (shelfFilter === 'owned') return entitlements.has(b.id);
        if (shelfFilter === 'offline') return offlineIds.has(b.id);
        return (progressMap[b.id]?.last_read_page ?? 0) > 1;
      });
      return filterAndSortBooks(subset, { query, tier: 'all', category, sort });
    }
    return [];
  }, [books, tab, shelfFilter, query, category, sort, wishlistIds, entitlements, offlineIds, progressMap]);

  const handleBagCheckout = async () => {
    let created = 0;
    let lastError: string | null = null;
    for (const item of bagItems) {
      const res = await createCheckoutOrder({ book: item.book, provider, userId: authUser?.id });
      if (res.error) {
        lastError = res.error;
        continue;
      }
      if (res.order) {
        created += 1;
        const session = await startCheckoutSession({ orderId: res.order.id, provider });
        if (session.checkout_url && session.checkout_url.startsWith('https://')) {
          clearBookBag();
          window.location.assign(session.checkout_url);
          return;
        }
      }
    }
    if (created > 0) {
      clearBookBag();
      setBagItems([]);
      setBagOpen(false);
      await reloadAll();
      setTab('orders');
      showToast(`Created ${created} pending order(s). Entitlements unlock after verified confirmation.`);
    } else {
      showToast(lastError ?? 'Unable to create order.');
    }
  };

  const renderBookItem = (book: BookSummary) => {
    const owned = entitlements.has(book.id);
    const accessible = canAccessFullBook(book.is_free, entitlements, book.id);
    const inBag = bagItems.some((it) => it.book.id === book.id);
    const props = {
      book,
      owned,
      saved: wishlistIds.includes(book.id),
      offline: offlineIds.has(book.id),
      inBag,
      lastReadPage: getReadingProgress(book.id).last_read_page,
      onToggleSave: () => {
        const res = toggleWishlistBook(book.id);
        setWishlistIds(res.ids);
        showToast(res.saved ? `Saved "${book.title}"` : `Removed "${book.title}" from saved`);
      },
      onPrimaryAction: () => {
        if (accessible) navigate(`/library/${encodeURIComponent(book.id)}/read`);
        else if (inBag) setBagOpen(true);
        else {
          const res = addToBookBag(book);
          setBagItems(res.items);
          showToast(`Added "${book.title}" to your bag`);
        }
      },
    };
    return viewMode === 'grid' ? (
      <BookCard key={book.id} {...props} />
    ) : (
      <BookListRow key={book.id} {...props} />
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Bag Pill */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">Library</h2>
          <p className="mt-1 text-sm text-secondary">
            Timeless Christian classics, daily reading, and your personal bookshelf.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setBagOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
        >
          <ShoppingBag className="h-4 w-4 text-accent" />
          <span>Bag</span>
          {bagItems.length > 0 && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-ink">
              {bagItems.length}
            </span>
          )}
        </button>
      </header>

      {/* Primary Navigation Pills */}
      <nav aria-label="Library sections" className="flex flex-wrap gap-2">
        {(
          [
            ['classics', 'Free Classics'],
            ['bookstore', 'Bookstore (Preview)'],
            ['discover', 'Discover'],
            ['my_library', `My Library (${wishlistIds.length})`],
            ['orders', `Orders (${orders.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setCategory('all');
            }}
            className={`min-h-[40px] rounded-full border px-4 text-xs font-semibold transition-colors ${
              tab === id
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-border bg-surface text-secondary hover:text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Featured Daily Devotional Card on Classics Tab */}
      {tab === 'classics' && (
        <section className="rounded-3xl border border-accent/25 bg-gradient-to-br from-surface via-surface to-elevated p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                Daily Reading · {dailyDevo.scripture_ref}
              </p>
              <h3 className="text-xl font-bold tracking-tight text-primary">{dailyDevo.title}</h3>
              <blockquote className="font-serif text-sm italic leading-relaxed text-primary/90">
                “{dailyDevo.scripture}”
              </blockquote>
              <p className="text-xs leading-relaxed text-secondary">{dailyDevo.reflection}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/library/${encodeURIComponent(dailyDevo.book_id)}/read?page=${dailyDevo.page}`}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
              >
                <BookOpen className="h-4 w-4" /> Read Classic
              </Link>
              <button
                type="button"
                onClick={() => {
                  const excerpt = truncateExcerpt(dailyDevo.scripture, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
                  const params = new URLSearchParams({
                    ref: 'book',
                    id: dailyDevo.book_id,
                    page: String(dailyDevo.page),
                    excerpt,
                  });
                  navigate(`/notebook?${params.toString()}`);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Honest Continue Reading Shelf (only when saved progress exists) */}
      {tab === 'classics' && continueReading.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-primary">Continue Reading</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {continueReading.map((b) => (
              <BookListRow
                key={b.id}
                book={b}
                owned={entitlements.has(b.id)}
                saved={wishlistIds.includes(b.id)}
                offline={offlineIds.has(b.id)}
                inBag={false}
                lastReadPage={getReadingProgress(b.id).last_read_page}
                onToggleSave={() => {
                  const res = toggleWishlistBook(b.id);
                  setWishlistIds(res.ids);
                  showToast(res.saved ? 'Saved for later' : 'Removed from saved');
                }}
                onPrimaryAction={() => navigate(`/library/${encodeURIComponent(b.id)}/read`)}
              />
            ))}
          </div>
        </section>
      )}

      {tab === 'bookstore' && (
        <div role="status" className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
          Bookstore preview only — live checkout and purchases remain disabled until billing and publisher agreements are approved.
        </div>
      )}

      {isSampleData && tab === 'classics' && (
        <p className="text-xs text-secondary">
          Showing curated public-domain reading excerpts ready offline. Full PDF editions connect automatically when published.
        </p>
      )}

      {/* My Library Sub-filters */}
      {tab === 'my_library' && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['saved', `Saved (${wishlistIds.length})`],
              ['reading', `In Progress (${continueReading.length})`],
              ['owned', `Owned (${entitlements.size})`],
              ['offline', `Offline (${offlineIds.size})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={shelfFilter === id}
              onClick={() => setShelfFilter(id)}
              className={`min-h-[34px] rounded-full border px-3.5 text-xs font-medium ${
                shelfFilter === id
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-border bg-surface text-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Shared Search / Category / Sort / View Toolbar for Catalog Tabs */}
      {(tab === 'classics' || tab === 'bookstore' || tab === 'my_library') && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-secondary" />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, author, or topic…"
                className="min-h-[42px] w-full rounded-full border border-border bg-surface pl-10 pr-10 text-sm text-primary placeholder:text-secondary/70"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-2 flex h-7 w-7 items-center justify-center rounded-full text-secondary hover:bg-elevated"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>

            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-primary"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'All categories' : cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort books"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-primary"
            >
              <option value="featured">Featured</option>
              <option value="alpha">Title A–Z</option>
              <option value="newest">Newest first</option>
            </select>

            <button
              type="button"
              aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
              onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
              className="flex h-[40px] w-[40px] items-center justify-center rounded-full border border-border bg-surface text-primary hover:border-accent"
            >
              {viewMode === 'grid' ? <List className="h-4 w-4" /> : <Grid2X2 className="h-4 w-4" />}
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
              ))}
            </div>
          ) : visibleBooks.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-surface px-6 py-12 text-center">
              {tab === 'my_library' ? (
                <Heart className="h-8 w-8 text-secondary/60" />
              ) : (
                <BookOpen className="h-8 w-8 text-secondary/60" />
              )}
              <p className="text-sm font-semibold text-primary">
                {tab === 'my_library'
                  ? 'Nothing on this shelf yet'
                  : 'No books match your filters'}
              </p>
              <p className="max-w-xs text-xs text-secondary">
                {tab === 'my_library'
                  ? 'Tap the heart on any book card to save it for later, or start reading a classic.'
                  : 'Try clearing your search keyword or switching to All categories.'}
              </p>
            </div>
          ) : (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
                  : 'space-y-2.5'
              }
            >
              {visibleBooks.map(renderBookItem)}
            </div>
          )}
        </>
      )}

      {/* Discover Tab (Open Library live Christian catalog search — read-only metadata) */}
      {tab === 'discover' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1 max-w-md">
              <Compass className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-secondary" />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder="Search Open Library (e.g. Spurgeon, prayer)…"
                className="min-h-[42px] w-full rounded-full border border-border bg-surface pl-10 pr-10 text-sm text-primary placeholder:text-secondary/70"
              />
              {discoverQuery && (
                <button
                  type="button"
                  aria-label="Clear discovery search"
                  onClick={() => setDiscoverQuery('')}
                  className="absolute right-2.5 top-2 flex h-7 w-7 items-center justify-center rounded-full text-secondary hover:bg-elevated"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DISCOVERY_PRESETS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setDiscoverQuery(term)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  discoverQuery.toLowerCase() === term.toLowerCase()
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-border bg-surface text-secondary hover:text-primary'
                }`}
              >
                {term}
              </button>
            ))}
          </div>

          <p className="text-[11px] text-secondary">
            External catalog discovery powered by Open Library. These titles are shown for reference and reading ideas — full in-app reading depends on public-domain or publisher licensing.
          </p>

          {discoverLoading && (
            <div role="status" className="flex items-center justify-center gap-2 py-12 text-xs text-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-accent" /> Searching Open Library…
            </div>
          )}

          {!discoverLoading && discoverError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-xs text-warning">
              <span>{discoverError}</span>
              <button
                type="button"
                onClick={() => void runDiscoverSearch(discoverQuery)}
                className="min-h-[34px] rounded-full border border-warning/50 px-4 font-semibold hover:bg-warning/10"
              >
                Retry
              </button>
            </div>
          )}

          {!discoverLoading && !discoverError && discoverBooks.length === 0 && (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center text-xs text-secondary">
              No Open Library titles found for &ldquo;{discoverQuery}&rdquo;.
            </div>
          )}

          {!discoverLoading && !discoverError && discoverBooks.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {discoverBooks.map((item) => (
                <article
                  key={item.key}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface p-3 space-y-2"
                >
                  <BookCover
                    title={item.title}
                    author={item.author}
                    publishYear={item.publish_year}
                    coverUrl={item.cover_url}
                    theme="steel"
                  />
                  <div className="flex flex-1 flex-col gap-1">
                    <h4 className="line-clamp-2 text-sm font-bold leading-snug text-primary">
                      {item.title}
                    </h4>
                    <p className="truncate text-xs text-secondary">
                      {item.author}
                      {item.publish_year ? ` · ${item.publish_year}` : ''}
                    </p>
                    <a
                      href={`https://openlibrary.org${item.key}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto pt-2 text-xs font-semibold text-accent hover:underline"
                    >
                      View on Open Library →
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Orders & Receipts Tab */}
      {tab === 'orders' && (
        <section className="space-y-3 rounded-3xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-primary">
            <Receipt className="h-4 w-4 text-accent" /> Order History &amp; Receipts
          </h3>
          {orders.length === 0 ? (
            <p className="py-6 text-xs text-secondary">
              No bookstore orders yet. Paid titles you add to your Bag will appear here once submitted.
            </p>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-canvas px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-primary">{ord.book_title}</p>
                  <p className="text-secondary">
                    {ord.provider.toUpperCase()} · {ord.created_at.slice(0, 10)} · Ref {ord.id.slice(0, 8)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-primary tabular-nums">
                    {formatPrice(ord.total_cents, ord.currency)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      ord.status === 'paid'
                        ? 'bg-answered/15 text-answered'
                        : ord.status === 'refunded'
                          ? 'bg-danger/15 text-danger'
                          : 'bg-warning/15 text-warning'
                    }`}
                  >
                    {ord.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      <BagDrawer
        open={bagOpen}
        items={bagItems}
        provider={provider}
        onProviderChange={setProvider}
        onRemove={(id) => setBagItems(removeFromBookBag(id))}
        onClear={() => {
          clearBookBag();
          setBagItems([]);
        }}
        onCheckout={handleBagCheckout}
        onClose={() => setBagOpen(false)}
      />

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
