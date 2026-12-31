import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Library,
  NotebookPen,
  Receipt,
  Search,
  Settings2,
  ShoppingBag,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  truncateExcerpt,
  type BagItem,
  type BookCollection,
  type BookSummary,
  type PaymentProviderName,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import {
  cleanupRevokedPaidPdfCache,
  createCheckoutOrder,
  loadActiveEntitlements,
  loadMyOrders,
  startCheckoutSession,
} from '../../../lib/library-store';
import { BagDrawer } from '../components/BagDrawer';
import { BookCard, BookListRow } from '../components/BookCard';
import {
  LibraryEmptyShelf,
  LibraryErrorState,
  LibraryOfflineBanner,
  LibrarySkeleton,
} from '../components/LibraryStates';
import { pickDailyDevotional } from '../data/classic-books';
import {
  LIBRARY_STATE_CHANGED,
  STORE_ENABLED,
  addToBookBag,
  clearBookBag,
  getAllReadingProgressMap,
  getBagItems,
  getCollections,
  getLibraryCatalog,
  getReadingProgress,
  getWishlistIds,
  listOfflineBookIds,
  loadOpenLibraryShelves,
  removeFromBookBag,
  toggleWishlistBook,
} from '../data/library-repository';

/**
 * Library Home (`/library`) — SRS §3 & §4.1:
 * - Continue reading FIRST when a book is in progress (LIB-DIS-01)
 * - Admin-curated shelves in admin-set order (LIB-DIS-02)
 * - Sideways-scrolling shelves on phone, wider grid on desktop (§6.1)
 * - No Buy buttons while store is disabled (LIB-STO-06)
 */
export function LibraryHomePage() {
  const { authUser, role } = useAuth();
  const navigate = useNavigate();
  const [dailyDevo] = useState(() => pickDailyDevotional());

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [collections, setCollections] = useState<BookCollection[]>(() => getCollections());
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [orderCount, setOrderCount] = useState(0);
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getWishlistIds());
  const [bagItems, setBagItems] = useState<BagItem[]>(() => getBagItems());
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [olLoading, setOlLoading] = useState(false);
  const [olNotice, setOlNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [bagOpen, setBagOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');
  const [toast, setToast] = useState<string | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const canManageLibrary = role === 'admin' || role === 'moderator';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, entRes, ordRes] = await Promise.all([
        getLibraryCatalog(),
        loadActiveEntitlements(authUser?.id),
        loadMyOrders(authUser?.id),
      ]);
      setBooks(catRes.books);
      setCollections(getCollections());
      setEntitlements(entRes);
      setOrderCount(ordRes.length);
      if (authUser?.id && navigator.onLine && !catRes.isSampleData) {
        await cleanupRevokedPaidPdfCache(entRes);
      }
      setOfflineIds(await listOfflineBookIds());

      // Load live Open Library metadata shelves directly into the internal Library
      setOlLoading(true);
      void loadOpenLibraryShelves().then((olRes) => {
        setOlLoading(false);
        if (olRes.books.length > 0) {
          setBooks((prev) => {
            const map = new Map(prev.map((b) => [b.id, b]));
            for (const b of olRes.books) map.set(b.id, b);
            return Array.from(map.values());
          });
          setCollections((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            for (const c of olRes.collections) map.set(c.id, c);
            return Array.from(map.values()).sort((a, b) => a.display_order - b.display_order);
          });
        }
        setOlNotice(olRes.error);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the library right now.');
    } finally {
      setLoading(false);
    }
  }, [authUser?.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const onChange = () => {
      setWishlistIds(getWishlistIds());
      setBagItems(getBagItems());
      setCollections(getCollections());
      void listOfflineBookIds().then(setOfflineIds);
    };
    window.addEventListener(LIBRARY_STATE_CHANGED, onChange);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, onChange);
  }, []);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const progressMap = getAllReadingProgressMap();

  const continueReading = useMemo(
    () =>
      books
        .filter(
          (b) =>
            canAccessFullBook(b.is_free, entitlements, b.id) &&
            (progressMap[b.id]?.last_read_page ?? 0) > 1
        )
        .sort(
          (a, b) =>
            Date.parse(progressMap[b.id]?.updated_at ?? '0') -
            Date.parse(progressMap[a.id]?.updated_at ?? '0')
        )
        .slice(0, 4),
    [books, entitlements, progressMap]
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    navigate(q ? `/library/search?q=${encodeURIComponent(q)}` : '/library/search');
  };

  const handleBagCheckout = async () => {
    let created = 0;
    for (const item of bagItems) {
      const res = await createCheckoutOrder({ book: item.book, provider, userId: authUser?.id });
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
      navigate('/library/orders');
    } else {
      showToast('Unable to start checkout right now.');
    }
  };

  const openBookCardAction = (book: BookSummary) => {
    if (book.source_kind === 'openlibrary') {
      navigate(`/library/${encodeURIComponent(book.id)}`);
      return;
    }
    const accessible = canAccessFullBook(book.is_free, entitlements, book.id);
    if (accessible) {
      navigate(`/library/${encodeURIComponent(book.id)}/read`);
    } else if (!STORE_ENABLED) {
      navigate(`/library/${encodeURIComponent(book.id)}`);
    } else if (bagItems.some((it) => it.book.id === book.id)) {
      setBagOpen(true);
    } else {
      const res = addToBookBag(book);
      setBagItems(res.items);
      showToast(`Added "${book.title}" to your bag`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick Route Links */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">Library</h2>
          <p className="mt-1 text-sm text-secondary">
            Timeless Christian classics, daily reading, and your personal bookshelf.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageLibrary && (
            <Link
              to="/admin/library"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              <Settings2 className="h-4 w-4 text-accent" /> Manage
            </Link>
          )}
          {STORE_ENABLED && (
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              <ShoppingBag className="h-4 w-4 text-accent" />
              Bag ({bagItems.length})
            </button>
          )}
        </div>
      </header>

      {/* Search Bar + Section Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={handleSearchSubmit} className="relative min-w-[220px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-secondary" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search books, authors, or Bible books…"
            className="min-h-[44px] w-full rounded-full border border-border bg-surface pl-10 pr-4 text-sm text-primary placeholder:text-secondary/70"
          />
        </form>

        <nav aria-label="Library navigation" className="flex flex-wrap gap-2">
          <Link
            to="/library/search"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
          >
            <Search className="h-3.5 w-3.5 text-accent" /> Browse all
          </Link>
          <Link
            to="/library/shelves"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
          >
            <Library className="h-3.5 w-3.5 text-accent" /> My shelves
          </Link>
          {(STORE_ENABLED || orderCount > 0) && (
            <Link
              to="/library/orders"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              <Receipt className="h-3.5 w-3.5 text-accent" /> Orders ({orderCount})
            </Link>
          )}
        </nav>
      </div>

      {isOffline && <LibraryOfflineBanner />}
      {loading && <LibrarySkeleton variant="home" />}
      {!loading && error && <LibraryErrorState message={error} onRetry={() => void reload()} />}

      {!loading && !error && (
        <div className="space-y-8">
          {/* 1. Continue Reading FIRST when user has a book in progress (LIB-DIS-01) */}
          {continueReading.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold tracking-tight text-primary">Continue reading</h3>
                <Link to="/library/shelves?tab=reading" className="text-xs font-semibold text-accent hover:underline">
                  See all
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {continueReading.map((book) => (
                  <BookListRow
                    key={book.id}
                    book={book}
                    owned={entitlements.has(book.id)}
                    saved={wishlistIds.includes(book.id)}
                    offline={offlineIds.has(book.id)}
                    inBag={bagItems.some((it) => it.book.id === book.id)}
                    storeEnabled={STORE_ENABLED}
                    lastReadPage={getReadingProgress(book.id).last_read_page}
                    onToggleSave={() => {
                      const res = toggleWishlistBook(book.id);
                      setWishlistIds(res.ids);
                      showToast(res.saved ? `Added "${book.title}" to Want to read` : `Removed from shelf`);
                    }}
                    onPrimaryAction={() => openBookCardAction(book)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Featured Daily Reading Devotional Card */}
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
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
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
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
                >
                  <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
                </button>
              </div>
            </div>
          </section>

          {/* 2. Admin-curated shelves in admin-set order (LIB-DIS-02) */}
          {collections.length === 0 ? (
            <LibraryEmptyShelf
              title="No curated shelves yet"
              description="Browse the full catalog to find free Christian classics ready to read."
            />
          ) : (
            collections.map((col) => {
              const shelfBooks = col.book_ids
                .map((id) => bookMap.get(id))
                .filter((b): b is BookSummary => Boolean(b));
              if (shelfBooks.length === 0) return null;
              return (
                <section key={col.id} className="space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold tracking-tight text-primary">{col.title}</h3>
                      {col.description && (
                        <p className="text-xs text-secondary">{col.description}</p>
                      )}
                    </div>
                    <Link
                      to={
                        col.id.startsWith('ol-shelf-')
                          ? `/library/search?q=${encodeURIComponent(col.title.split('&')[0]?.trim() ?? col.title)}`
                          : '/library/search'
                      }
                      className="text-xs font-semibold text-accent hover:underline"
                    >
                      Explore all
                    </Link>
                  </div>

                  {/* Sideways-scrolling shelf on phone, clean grid on desktop (§6.1) */}
                  <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 lg:grid-cols-4">
                    {shelfBooks.map((book) => (
                      <div key={book.id} className="w-44 shrink-0 md:w-auto">
                        <BookCard
                          book={book}
                          owned={entitlements.has(book.id)}
                          saved={wishlistIds.includes(book.id)}
                          offline={offlineIds.has(book.id)}
                          inBag={bagItems.some((it) => it.book.id === book.id)}
                          storeEnabled={STORE_ENABLED}
                          lastReadPage={getReadingProgress(book.id).last_read_page}
                          onToggleSave={() => {
                            const res = toggleWishlistBook(book.id);
                            setWishlistIds(res.ids);
                            showToast(
                              res.saved ? `Added "${book.title}" to Want to read` : 'Removed from shelf'
                            );
                          }}
                          onPrimaryAction={() => openBookCardAction(book)}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              );
            })
          )}

          {olLoading && (
            <p role="status" className="text-xs text-secondary">
              Loading Open Library catalog shelves…
            </p>
          )}
          {!olLoading && olNotice && (
            <p role="status" className="text-xs text-secondary">
              {olNotice}
            </p>
          )}
        </div>
      )}

      {STORE_ENABLED && (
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
