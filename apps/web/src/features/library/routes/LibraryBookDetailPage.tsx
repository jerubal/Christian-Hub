import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  Heart,
  Lock,
  NotebookPen,
  Share2,
  ShoppingBag,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  computeReadingPercent,
  formatPrice,
  truncateExcerpt,
  type BagItem,
  type BookSummary,
  type PaymentProviderName,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import {
  cacheFreePdfOffline,
  createCheckoutOrder,
  getReadingProgress,
  loadActiveEntitlements,
  loadBookCatalog,
  removeCachedPdf,
  startCheckoutSession,
} from '../../../lib/library-store';
import { BagDrawer } from '../components/BagDrawer';
import { BookCard } from '../components/BookCard';
import { BookCover } from '../components/BookCover';
import { LibraryReaderView } from '../components/LibraryReaderView';
import {
  LIBRARY_STATE_CHANGED,
  addToBookBag,
  clearBookBag,
  getBagItems,
  getWishlistIds,
  listOfflineBookIds,
  removeFromBookBag,
  toggleWishlistBook,
} from '../data/library-repository';

/**
 * Dedicated Book Detail & Reader page (`/library/:bookId` and `/library/:bookId/read`).
 * Deep links carrying `?page=N` open straight into the reader so Notebook/Bible/Community
 * citations stay one tap away.
 */
export function LibraryBookDetailPage({ forceRead = false }: { forceRead?: boolean }) {
  const { bookId } = useParams<{ bookId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { authUser } = useAuth();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getWishlistIds());
  const [bagItems, setBagItems] = useState<BagItem[]>(() => getBagItems());
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const refreshLocal = useCallback(async () => {
    setWishlistIds(getWishlistIds());
    setBagItems(getBagItems());
    setOfflineIds(await listOfflineBookIds());
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([loadBookCatalog(), loadActiveEntitlements(authUser?.id), listOfflineBookIds()]).then(
      ([catRes, entRes, offSet]) => {
        if (!active) return;
        setBooks(catRes.books);
        setEntitlements(entRes);
        setOfflineIds(offSet);
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  useEffect(() => {
    const listener = () => void refreshLocal();
    window.addEventListener(LIBRARY_STATE_CHANGED, listener);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, listener);
  }, [refreshLocal]);

  const book = useMemo(() => books.find((b) => b.id === bookId) ?? null, [books, bookId]);
  const hasFullAccess = book ? canAccessFullBook(book.is_free, entitlements, book.id) : false;
  const openReaderDirectly = forceRead || searchParams.has('page');

  const related = useMemo(() => {
    if (!book) return [];
    return books
      .filter((b) => b.id !== book.id && (b.category === book.category || b.author === book.author))
      .slice(0, 4);
  }, [books, book]);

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
      showToast(`Created ${created} pending order(s). View under Library → Orders.`);
    } else {
      showToast(lastError ?? 'Could not create order right now.');
    }
  };

  if (loading) {
    return (
      <div role="status" aria-label="Loading book" className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded-lg bg-surface" />
        <div className="h-72 animate-pulse rounded-3xl border border-border bg-surface" />
      </div>
    );
  }

  if (!book) {
    return (
      <section className="space-y-3 rounded-3xl border border-border bg-surface p-6 text-center">
        <h2 className="text-xl font-bold text-primary">Book not found</h2>
        <p className="text-xs text-secondary">This title may have been moved or unpublished.</p>
        <Link to="/library" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
          Back to Library
        </Link>
      </section>
    );
  }

  // Open Reader directly when visiting `/library/:bookId/read` or `?page=N`
  if (openReaderDirectly && hasFullAccess) {
    return <LibraryReaderView book={book} onOfflineChanged={() => void refreshLocal()} />;
  }

  const prog = getReadingProgress(book.id);
  const pct = hasFullAccess && prog.last_read_page > 1 ? computeReadingPercent(prog.last_read_page, book.page_count) : 0;
  const saved = wishlistIds.includes(book.id);
  const inBag = bagItems.some((it) => it.book.id === book.id);
  const isOffline = offlineIds.has(book.id);
  const sampleText = book.sample_pages?.[0];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/library" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
        </Link>
        <button
          type="button"
          onClick={() => setBagOpen(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
        >
          <ShoppingBag className="h-3.5 w-3.5 text-accent" />
          Bag ({bagItems.length})
        </button>
      </div>

      {/* Hero Book Detail Card (inspired by grace_book_store's BookDetailScreen) */}
      <section className="grid gap-6 rounded-3xl border border-border bg-surface p-5 sm:grid-cols-[200px,1fr] sm:p-7">
        <div className="mx-auto w-full max-w-[200px]">
          <BookCover
            title={book.title}
            author={book.author}
            publishYear={book.publish_year}
            coverUrl={book.cover_url}
            theme={book.cover_theme}
            size="lg"
          />
        </div>

        <div className="flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  hasFullAccess ? 'bg-answered/15 text-answered' : 'bg-warning/15 text-warning'
                }`}
              >
                {!hasFullAccess && <Lock className="h-3 w-3" />}
                {book.is_free ? 'Free Classic' : hasFullAccess ? 'Owned' : formatPrice(book.price_cents, book.currency)}
              </span>
              <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-medium text-secondary">
                {book.category}
              </span>
              {book.publish_year && (
                <span className="text-[11px] text-secondary tabular-nums">{book.publish_year}</span>
              )}
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-primary sm:text-3xl">
              {book.title}
            </h2>
            <p className="text-sm text-secondary">
              {book.author} · {book.page_count} page{book.page_count === 1 ? '' : 's'}
              {book.attribution ? ` · ${book.attribution}` : ''}
            </p>
            <p className="max-w-[65ch] text-sm leading-relaxed text-secondary">{book.description}</p>

            {pct > 0 && (
              <div className="max-w-sm space-y-1 pt-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-secondary tabular-nums">
                  Reading progress: Page {prog.last_read_page} of {book.page_count} ({pct}%)
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {hasFullAccess ? (
              <button
                type="button"
                onClick={() => navigate(`/library/${encodeURIComponent(book.id)}/read`)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink shadow-sm"
              >
                <BookOpen className="h-4 w-4" />
                {prog.last_read_page > 1 ? `Resume Page ${prog.last_read_page}` : 'Read Now'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (inBag) {
                    setBagOpen(true);
                  } else {
                    const res = addToBookBag(book);
                    setBagItems(res.items);
                    showToast(`Added "${book.title}" to your bag`);
                  }
                }}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink shadow-sm"
              >
                {inBag ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                {inBag ? 'In Bag · View Bag' : `Add to Bag · ${formatPrice(book.price_cents, book.currency)}`}
              </button>
            )}

            <button
              type="button"
              aria-pressed={saved}
              onClick={() => {
                const res = toggleWishlistBook(book.id);
                setWishlistIds(res.ids);
                showToast(res.saved ? 'Saved to My Library' : 'Removed from saved books');
              }}
              className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold ${
                saved ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-elevated text-primary'
              }`}
            >
              <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
              {saved ? 'Saved' : 'Save for Later'}
            </button>

            {book.is_free && book.pdf_url && (
              <button
                type="button"
                onClick={async () => {
                  if (isOffline) {
                    await removeCachedPdf(book.id);
                    showToast('Removed offline copy');
                  } else {
                    const res = await cacheFreePdfOffline(book.id, book.pdf_url!);
                    showToast(res.ok ? 'Saved for offline reading' : (res.error ?? 'Download failed'));
                  }
                  await refreshLocal();
                }}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                <Download className="h-4 w-4" />
                {isOffline ? 'Remove Offline' : 'Save Offline'}
              </button>
            )}

            <button
              type="button"
              aria-label="Copy book link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  showToast('Book link copied');
                } catch {
                  showToast('Copy unavailable');
                }
              }}
              className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-border bg-elevated text-primary hover:border-accent"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>

          {!hasFullAccess && (
            <p className="text-[11px] text-secondary">
              Preview listing only — live purchases remain disabled until billing and publisher agreements are approved. Full books unlock only after verified payment confirmation.
            </p>
          )}
        </div>
      </section>

      {/* Featured Quote / Scripture callout */}
      {book.featured_quote && (
        <section className="space-y-3 rounded-3xl border border-accent/30 bg-accent/5 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            Notable Excerpt {book.featured_scripture ? `· ${book.featured_scripture}` : ''}
          </p>
          <blockquote className="font-serif text-base italic leading-relaxed text-primary">
            “{book.featured_quote}”
          </blockquote>
          <button
            type="button"
            onClick={() => {
              const excerpt = truncateExcerpt(book.featured_quote!, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
              const params = new URLSearchParams({ ref: 'book', id: book.id, page: '1', excerpt });
              navigate(`/notebook?${params.toString()}`);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-accent/40 px-4 text-xs font-semibold text-accent hover:bg-accent/10"
          >
            <NotebookPen className="h-3.5 w-3.5" /> Save Quote to Notebook
          </button>
        </section>
      )}

      {/* Expandable Sample Chapter Preview */}
      {sampleText && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-primary">
              {hasFullAccess ? 'Opening Excerpt' : 'Free Sample Preview'}
            </h3>
            <button
              type="button"
              onClick={() => setSampleOpen((v) => !v)}
              className="text-xs font-semibold text-accent hover:underline"
            >
              {sampleOpen ? 'Hide Preview' : 'Read Sample'}
            </button>
          </div>
          {sampleOpen && (
            <p className="max-w-[68ch] font-serif text-sm leading-[1.85] text-primary">
              {sampleText}
            </p>
          )}
        </section>
      )}

      {/* Bookmarked Pages */}
      {hasFullAccess && prog.bookmarks.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-primary">Your Bookmarks</h3>
          <div className="flex flex-wrap gap-2">
            {prog.bookmarks.map((p) => (
              <Link
                key={p}
                to={`/library/${encodeURIComponent(book.id)}/read?page=${p}`}
                className="rounded-full border border-border bg-surface px-4 py-1.5 text-xs font-semibold hover:border-accent"
              >
                Page {p}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Related Books */}
      {related.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-primary">More Like This</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {related.map((rel) => {
              const relOwned = entitlements.has(rel.id);
              const relAccess = canAccessFullBook(rel.is_free, entitlements, rel.id);
              const relInBag = bagItems.some((it) => it.book.id === rel.id);
              return (
                <BookCard
                  key={rel.id}
                  book={rel}
                  owned={relOwned}
                  saved={wishlistIds.includes(rel.id)}
                  offline={offlineIds.has(rel.id)}
                  inBag={relInBag}
                  lastReadPage={getReadingProgress(rel.id).last_read_page}
                  onToggleSave={() => {
                    const res = toggleWishlistBook(rel.id);
                    setWishlistIds(res.ids);
                    showToast(res.saved ? 'Saved for later' : 'Removed from saved books');
                  }}
                  onPrimaryAction={() => {
                    if (relAccess) navigate(`/library/${encodeURIComponent(rel.id)}/read`);
                    else if (relInBag) setBagOpen(true);
                    else {
                      const res = addToBookBag(rel);
                      setBagItems(res.items);
                      showToast(`Added "${rel.title}" to your bag`);
                    }
                  }}
                />
              );
            })}
          </div>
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
