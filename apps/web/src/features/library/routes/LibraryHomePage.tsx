import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Library, Receipt, Search, Settings2, ShoppingBag } from 'lucide-react';
import {
  canAccessFullBook,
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
import { BookCard } from '../components/BookCard';
import { ContinueCard } from '../components/ContinueCard';
import {
  LibraryEmptyShelf,
  LibraryErrorState,
  LibraryOfflineBanner,
  LibrarySkeleton,
} from '../components/LibraryStates';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import { Shelf } from '../components/Shelf';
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
 * Reading Room Home (`/library`) — SRS §13, §14.1:
 * - Warm paper/charcoal surfaces letting book covers carry the color.
 * - Continue reading is the LARGEST element on Home (or calm "Start here" card for new readers).
 * - Need-based shelves ("New to faith", "Prayer", "Classics", plus live Open Library shelves).
 */
export function LibraryHomePage() {
  const { authUser, role } = useAuth();
  const navigate = useNavigate();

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
  const [bagOpen, setBagOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');
  const [toast, setToast] = useState<string | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const canManageLibrary = role === 'admin' || role === 'moderator';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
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

  const activeReadingBook = useMemo(() => {
    const candidates = books
      .filter(
        (b) =>
          b.source_kind !== 'openlibrary' &&
          canAccessFullBook(b.is_free, entitlements, b.id) &&
          (progressMap[b.id]?.last_read_page ?? 0) > 1
      )
      .sort(
        (a, b) =>
          Date.parse(progressMap[b.id]?.updated_at ?? '0') -
          Date.parse(progressMap[a.id]?.updated_at ?? '0')
      );
    return candidates[0] ?? null;
  }, [books, entitlements, progressMap]);

  const starterBook = useMemo(
    () =>
      books.find((b) => b.id === 'classic-pilgrims-progress') ??
      books.find((b) => b.is_free && b.source_kind !== 'openlibrary') ??
      null,
    [books]
  );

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

  return (
    <ReadingRoomShell>
      <div className="space-y-8">
        {/* Quiet Reading Room header (§14.1) */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-3xl font-bold tracking-tight text-primary">Library</h2>

          <nav aria-label="Library navigation" className="flex flex-wrap items-center gap-2">
            <Link
              to="/library/search"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent"
            >
              <Search className="h-4 w-4 text-accent" /> Search
            </Link>
            <Link
              to="/library/shelves"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent"
            >
              <Library className="h-4 w-4 text-accent" /> My shelves
            </Link>
            {(STORE_ENABLED || orderCount > 0) && (
              <Link
                to="/library/orders"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent"
              >
                <Receipt className="h-4 w-4 text-accent" /> Orders
              </Link>
            )}
            {canManageLibrary && (
              <Link
                to="/admin/library"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent"
              >
                <Settings2 className="h-4 w-4 text-accent" /> Manage
              </Link>
            )}
            {STORE_ENABLED && (
              <button
                type="button"
                onClick={() => setBagOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary rr-motion hover:border-accent"
              >
                <ShoppingBag className="h-4 w-4 text-accent" /> Bag ({bagItems.length})
              </button>
            )}
          </nav>
        </header>

        {isOffline && <LibraryOfflineBanner />}
        {loading && <LibrarySkeleton variant="home" />}
        {!loading && error && <LibraryErrorState message={error} onRetry={() => void reload()} />}

        {!loading && !error && (
          <div className="space-y-9">
            {/* Largest Hero Card: Continue reading (or Start here for new readers) (§13.1, §14.1) */}
            {activeReadingBook ? (
              <ContinueCard
                book={activeReadingBook}
                lastReadPage={getReadingProgress(activeReadingBook.id).last_read_page}
              />
            ) : starterBook ? (
              <ContinueCard book={starterBook} lastReadPage={1} isNewReader />
            ) : null}

            {/* Need-based Shelves (built-in + live Open Library) */}
            {collections.length === 0 ? (
              <LibraryEmptyShelf
                title="No shelves yet"
                description="Search the catalog to discover free classics and Open Library books."
              />
            ) : (
              collections.map((col) => {
                const shelfBooks = col.book_ids
                  .map((id) => bookMap.get(id))
                  .filter((b): b is BookSummary => Boolean(b));
                if (shelfBooks.length === 0) return null;
                const seeAllQuery = col.id.startsWith('ol-shelf-')
                  ? col.title
                  : col.slug === 'new-to-faith'
                    ? 'faith'
                    : col.slug;
                return (
                  <Shelf
                    key={col.id}
                    title={col.title}
                    description={col.description}
                    seeAllTo={`/library/search?q=${encodeURIComponent(seeAllQuery)}`}
                  >
                    {shelfBooks.map((book) => (
                      <div key={book.id} className="w-36 shrink-0 sm:w-40 md:w-auto">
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
                              res.saved
                                ? `Saved “${book.title}” to Want to read`
                                : 'Removed from shelf'
                            );
                          }}
                          onPrimaryAction={() =>
                            book.source_kind === 'openlibrary'
                              ? navigate(`/library/${encodeURIComponent(book.id)}`)
                              : navigate(`/library/${encodeURIComponent(book.id)}/read`)
                          }
                        />
                      </div>
                    ))}
                  </Shelf>
                );
              })
            )}

            {olLoading && (
              <p role="status" className="text-xs text-secondary">
                Loading Open Library shelves…
              </p>
            )}
            {!olLoading && olNotice && (
              <p role="status" className="text-xs text-secondary">
                {olNotice}
              </p>
            )}
          </div>
        )}
      </div>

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
    </ReadingRoomShell>
  );
}
