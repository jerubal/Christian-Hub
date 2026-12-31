import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Flag,
  ListTree,
  NotebookPen,
  Share2,
  ShoppingBag,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  computeReadingPercent,
  formatBytes,
  formatPrice,
  truncateExcerpt,
  validateBookReview,
  type BagItem,
  type BookReviewRecord,
  type BookSummary,
  type PaymentProviderName,
  type ShelfStatus,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import {
  createCheckoutOrder,
  loadActiveEntitlements,
  removeCachedPdf,
  startCheckoutSession,
} from '../../../lib/library-store';
import { BagDrawer } from '../components/BagDrawer';
import { BookCard } from '../components/BookCard';
import { BookCover } from '../components/BookCover';
import {
  LibraryNoAccessState,
  LibraryOfflineBanner,
  LibrarySkeleton,
} from '../components/LibraryStates';
import { ShelfPickerMenu } from '../components/ShelfPickerMenu';
import {
  LIBRARY_STATE_CHANGED,
  STORE_ENABLED,
  addToBookBag,
  clearBookBag,
  deleteBookReview,
  downloadFreeBookWithProgress,
  getBagItems,
  getBookShelfStatus,
  getLibraryCatalog,
  getReadingProgress,
  getWishlistIds,
  listBookReviews,
  listGroupReadingPlans,
  listOfflineBookIds,
  loadOpenLibraryWorkMetadata,
  removeFromBookBag,
  reportBookReview,
  saveBookReview,
  saveGroupReadingPlan,
  setBookShelfStatus,
  toggleWishlistBook,
} from '../data/library-repository';
import { LibraryReaderView } from '../reader/LibraryReaderView';

/**
 * Book Detail & Reader routes (`/library/:bookId` and `/library/:bookId/read`).
 * - Redirects legacy `/library/:bookId?page=42` directly to `/library/:bookId/read?page=42` (SRS §3)
 * - Strictly ONE main action (Read, Resume, Preview, or Buy when store enabled) (LIB-DET-02)
 * - Shows file size, license, attribution, TOC, related books, reviews, group reading (LIB-DET-01..05, LIB-COM-01..03)
 */
export function LibraryBookDetailPage({ forceRead = false }: { forceRead?: boolean }) {
  const { bookId } = useParams<{ bookId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { authUser, role } = useAuth();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [shelfStatus, setShelfStatusState] = useState<ShelfStatus | null>(() =>
    bookId ? getBookShelfStatus(bookId) : null
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getWishlistIds());
  const [bagItems, setBagItems] = useState<BagItem[]>(() => getBagItems());
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [reviews, setReviews] = useState<BookReviewRecord[]>([]);
  const [olDetail, setOlDetail] = useState<{
    description: string | null;
    subjects: string[];
    subtitle: string | null;
    first_publish_date: string | null;
    excerpts: string[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');

  // Offline download progress & cancel (LIB-OFF-02)
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const dlAbortRef = useRef<AbortController | null>(null);

  // Review form (LIB-COM-01)
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Group reading quick schedule (LIB-COM-03)
  const [groupPlans, setGroupPlans] = useState(() => (bookId ? listGroupReadingPlans(bookId) : []));
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDue, setGroupDue] = useState('');

  const [toast, setToast] = useState<string | null>(null);
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const currentUserId = authUser?.id ?? 'guest-local';
  const currentUserName = authUser?.email?.split('@')[0] ?? 'Member';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const refreshLocal = useCallback(async () => {
    setWishlistIds(getWishlistIds());
    setBagItems(getBagItems());
    if (bookId) {
      setShelfStatusState(getBookShelfStatus(bookId));
      setReviews(listBookReviews(bookId));
      setGroupPlans(listGroupReadingPlans(bookId));
    }
    setOfflineIds(await listOfflineBookIds());
  }, [bookId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getLibraryCatalog({ includeUnpublished: role === 'admin' || role === 'moderator' }),
      loadActiveEntitlements(authUser?.id),
      listOfflineBookIds(),
    ]).then(([catRes, entRes, offSet]) => {
      if (!active) return;
      setBooks(catRes.books);
      setEntitlements(entRes);
      setOfflineIds(offSet);
      if (bookId) {
        setReviews(listBookReviews(bookId));
        setGroupPlans(listGroupReadingPlans(bookId));
        if (bookId.startsWith('ol-')) {
          void loadOpenLibraryWorkMetadata(bookId).then((det) => {
            if (active && det) setOlDetail(det);
          });
        } else {
          setOlDetail(null);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [authUser?.id, bookId, role]);

  useEffect(() => {
    const listener = () => void refreshLocal();
    window.addEventListener(LIBRARY_STATE_CHANGED, listener);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, listener);
  }, [refreshLocal]);

  const book = useMemo(() => books.find((b) => b.id === bookId) ?? null, [books, bookId]);

  const hasFullAccess = book ? canAccessFullBook(book.is_free, entitlements, book.id) : false;

  const related = useMemo(() => {
    if (!book) return [];
    const sameAuthor = books.filter((b) => b.id !== book.id && b.author === book.author);
    if (sameAuthor.length >= 4) return sameAuthor.slice(0, 4);
    const topicSet = new Set((book.topics ?? []).map((t) => t.toLowerCase()));
    const byTopicOrCategory = books.filter((b) => {
      if (b.id === book.id || b.author === book.author) return false;
      if (book.source_kind === 'openlibrary') {
        return (b.topics ?? []).some((t) => topicSet.has(t.toLowerCase()));
      }
      return b.category === book.category;
    });
    return [...sameAuthor, ...byTopicOrCategory].slice(0, 4);
  }, [books, book]);

  const myReview = reviews.find((r) => r.user_id === currentUserId) ?? null;
  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null;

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
    }
  };

  // SRS §3 REQUIRED REDIRECT: /library/:bookId?page=42 -> /library/:bookId/read?page=42
  // Placed after all hooks so React hook order never changes across the redirect.
  if (!forceRead && bookId && searchParams.has('page')) {
    const targetPage = encodeURIComponent(searchParams.get('page') ?? '1');
    return <Navigate to={`/library/${encodeURIComponent(bookId)}/read?page=${targetPage}`} replace />;
  }

  if (loading) return <LibrarySkeleton variant="detail" />;

  if (!book) {
    return (
      <section className="space-y-3 rounded-3xl border border-border bg-surface p-8 text-center">
        <h2 className="text-xl font-bold text-primary">Book not found</h2>
        <p className="text-xs text-secondary">This title may have been removed or unpublished.</p>
        <Link to="/library" className="inline-flex min-h-[44px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
          Back to Library
        </Link>
      </section>
    );
  }

  // Reader route (/library/:bookId/read)
  if (forceRead) {
    if (!hasFullAccess) {
      return (
        <LibraryNoAccessState
          title={book.title}
          reason={
            STORE_ENABLED
              ? 'Purchase this edition to read the full book, or read the free sample preview below.'
              : 'This edition is a preview listing while the bookstore is disabled. You can read the free sample below.'
          }
          onPreview={() => navigate(`/library/${encodeURIComponent(book.id)}`)}
        />
      );
    }
    return <LibraryReaderView book={book} onOfflineChanged={() => void refreshLocal()} />;
  }

  const prog = getReadingProgress(book.id);
  const pct =
    hasFullAccess && prog.last_read_page > 1
      ? computeReadingPercent(prog.last_read_page, book.page_count)
      : 0;
  const inBag = bagItems.some((it) => it.book.id === book.id);
  const isOfflineSaved = offlineIds.has(book.id);
  const sampleText = book.sample_pages?.[0];

  const handleSaveOffline = async () => {
    if (isOfflineSaved) {
      await removeCachedPdf(book.id);
      await refreshLocal();
      showToast('Removed offline copy');
      return;
    }
    if (!book.pdf_url) {
      showToast('This edition is already readable as a built-in excerpt offline.');
      return;
    }
    const ctrl = new AbortController();
    dlAbortRef.current = ctrl;
    setDownloadPct(0);
    const res = await downloadFreeBookWithProgress(book, {
      signal: ctrl.signal,
      onProgress: (loaded, total) => {
        setDownloadPct(total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 50);
      },
    });
    dlAbortRef.current = null;
    setDownloadPct(null);
    if (res.ok) {
      await refreshLocal();
      showToast('Saved for offline reading');
    } else {
      showToast(res.error ?? 'Download failed');
    }
  };

  const handleReviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = validateBookReview(rating, reviewBody);
    if (!check.valid) {
      setReviewError(check.error);
      return;
    }
    setReviewError(null);
    saveBookReview({
      book_id: book.id,
      user_id: currentUserId,
      author_display: currentUserName,
      rating,
      body: reviewBody,
    });
    setReviews(listBookReviews(book.id));
    showToast(myReview ? 'Updated your review' : 'Review posted');
  };

  return (
    <div className="space-y-7">
      {isOffline && <LibraryOfflineBanner />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/library" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
        </Link>
        {STORE_ENABLED && (
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
          >
            <ShoppingBag className="h-4 w-4 text-accent" /> Bag ({bagItems.length})
          </button>
        )}
      </div>

      {/* Hero Detail Layout: Cover left, details right on desktop; stacked on phone (§6.1) */}
      <section className="grid gap-6 rounded-3xl border border-border bg-surface p-5 sm:grid-cols-[210px,1fr] sm:p-7">
        <div className="mx-auto w-full max-w-[210px] space-y-3">
          <BookCover
            title={book.title}
            author={book.author}
            publishYear={book.publish_year}
            coverUrl={book.cover_url ? book.cover_url.replace('-M.jpg', '-L.jpg') : null}
            theme={book.cover_theme}
            size="lg"
          />

          {/* Strictly ONE main action: Read, Resume, Preview, Read on Open Library, or Buy (only when store enabled) */}
          {book.source_kind === 'openlibrary' ? (
            book.openlibrary_key ? (
              <a
                href={`https://openlibrary.org${book.openlibrary_key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm"
              >
                <BookOpen className="h-4 w-4" />
                {book.ia_id || book.ebook_access === 'public' ? 'Read on Open Library' : 'View on Open Library'}
              </a>
            ) : null
          ) : hasFullAccess ? (
            <button
              type="button"
              onClick={() => navigate(`/library/${encodeURIComponent(book.id)}/read`)}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm"
            >
              <BookOpen className="h-4 w-4" />
              {prog.last_read_page > 1 ? `Resume p.${prog.last_read_page}` : 'Read'}
            </button>
          ) : STORE_ENABLED ? (
            <button
              type="button"
              onClick={() => {
                if (inBag) setBagOpen(true);
                else {
                  const res = addToBookBag(book);
                  setBagItems(res.items);
                  showToast(`Added "${book.title}" to your bag`);
                }
              }}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm"
            >
              <ShoppingBag className="h-4 w-4" />
              {inBag ? 'In Bag · View' : `Buy · ${formatPrice(book.price_cents, book.currency)}`}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSampleOpen(true)}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm"
            >
              <BookOpen className="h-4 w-4" /> Preview
            </button>
          )}
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span
                className={`rounded-full px-2.5 py-0.5 font-bold ${
                  hasFullAccess ? 'bg-answered/15 text-answered' : 'bg-warning/15 text-warning'
                }`}
              >
                {book.is_free
                  ? 'Free'
                  : hasFullAccess
                    ? 'Owned'
                    : STORE_ENABLED
                      ? formatPrice(book.price_cents, book.currency)
                      : 'Preview'}
              </span>
              <span className="rounded-full bg-elevated px-2.5 py-0.5 font-medium text-secondary">
                {book.category}
              </span>
              <span className="rounded-full bg-elevated px-2.5 py-0.5 font-medium uppercase text-secondary">
                {book.language === 'am' ? 'አማርኛ' : book.language}
              </span>
              {avgRating && (
                <span className="inline-flex items-center gap-1 font-semibold text-warning tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-current" /> {avgRating} ({reviews.length})
                </span>
              )}
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-primary sm:text-3xl">
              {book.title}
            </h2>
            {olDetail?.subtitle && (
              <p className="text-sm font-medium text-primary/80">{olDetail.subtitle}</p>
            )}
            <p className="text-sm text-secondary">{book.author}</p>
            <p className="max-w-[66ch] text-sm leading-relaxed text-secondary">
              {olDetail?.description || book.description}
            </p>
            {(olDetail?.subjects?.length || book.topics?.length) ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(olDetail?.subjects?.length ? olDetail.subjects : book.topics ?? []).slice(0, 12).map((topic) => (
                  <Link
                    key={topic}
                    to={`/library/search?q=${encodeURIComponent(topic)}`}
                    className="rounded-full border border-border bg-elevated px-2.5 py-1 text-[11px] font-medium text-secondary hover:border-accent hover:text-primary"
                  >
                    {topic}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>

          {/* Complete Metadata (Built-in + Full Open Library fields) */}
          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-canvas p-4 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-secondary">Pages</dt>
              <dd className="mt-0.5 font-semibold text-primary tabular-nums">
                {book.page_count > 0 ? book.page_count : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">
                {book.source_kind === 'openlibrary' ? 'Editions' : 'File size'}
              </dt>
              <dd className="mt-0.5 font-semibold text-primary tabular-nums">
                {book.source_kind === 'openlibrary'
                  ? (book.edition_count ?? '—')
                  : book.file_size_bytes
                    ? formatBytes(book.file_size_bytes)
                    : 'Included'}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">
                {book.source_kind === 'openlibrary' ? 'Publisher' : 'License'}
              </dt>
              <dd className="mt-0.5 font-semibold text-primary">
                {book.source_kind === 'openlibrary'
                  ? (book.publisher ?? '—')
                  : (book.license_type ?? 'public_domain').replace(/_/g, ' ')}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Year</dt>
              <dd className="mt-0.5 font-semibold text-primary tabular-nums">
                {olDetail?.first_publish_date ?? book.publish_year ?? '—'}
              </dd>
            </div>
            {book.isbn && (
              <div>
                <dt className="text-secondary">ISBN</dt>
                <dd className="mt-0.5 font-semibold text-primary tabular-nums">{book.isbn}</dd>
              </div>
            )}
            {book.rating_average && book.rating_average > 0 ? (
              <div>
                <dt className="text-secondary">Open Library Rating</dt>
                <dd className="mt-0.5 font-semibold text-warning tabular-nums">
                  {book.rating_average.toFixed(2)} / 5
                  {book.rating_count && book.rating_count > 0 ? ` (${book.rating_count})` : ''}
                </dd>
              </div>
            ) : null}
            {book.ebook_access && (
              <div>
                <dt className="text-secondary">Edition Access</dt>
                <dd className="mt-0.5 font-semibold capitalize text-primary">
                  {book.ebook_access.replace(/_/g, ' ')}
                </dd>
              </div>
            )}
            {book.openlibrary_key && (
              <div>
                <dt className="text-secondary">Catalog ID</dt>
                <dd className="mt-0.5 truncate font-semibold text-primary">
                  {book.openlibrary_key.replace('/works/', '')}
                </dd>
              </div>
            )}
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-secondary">Attribution</dt>
              <dd className="mt-0.5 font-medium text-primary">
                {book.attribution ?? 'Public Domain'}
              </dd>
            </div>
          </dl>

          {pct > 0 && (
            <div className="max-w-sm space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-secondary tabular-nums">
                Progress: Page {prog.last_read_page} of {book.page_count} ({pct}%)
              </p>
            </div>
          )}

          {/* Secondary actions: Add to shelf, Save offline w/ size + cancel, Share (LIB-DET-03, LIB-OFF-02) */}
          <div className="flex flex-wrap items-center gap-2">
            <ShelfPickerMenu
              status={shelfStatus}
              onSelect={(next) => {
                setBookShelfStatus(book.id, next, authUser?.id);
                setShelfStatusState(next);
                showToast(next ? `Moved to ${next.replace(/_/g, ' ')}` : 'Removed from shelves');
              }}
            />

            {downloadPct !== null ? (
              <button
                type="button"
                onClick={() => dlAbortRef.current?.abort()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-warning px-4 text-xs font-semibold text-warning"
              >
                Cancel download ({downloadPct}%)
              </button>
            ) : (
              book.is_free && book.source_kind !== 'openlibrary' && (
                <button
                  type="button"
                  onClick={() => void handleSaveOffline()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
                >
                  <Download className="h-4 w-4 text-accent" />
                  {isOfflineSaved
                    ? 'Remove offline'
                    : `Save offline${book.file_size_bytes ? ` (${formatBytes(book.file_size_bytes)})` : ''}`}
                </button>
              )
            )}

            <button
              type="button"
              aria-label="Share book"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  showToast('Book link copied');
                } catch {
                  showToast('Copy unavailable');
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
        </div>
      </section>

      {/* Featured Quote */}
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
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-accent/40 px-4 text-xs font-semibold text-accent hover:bg-accent/10"
          >
            <NotebookPen className="h-3.5 w-3.5" /> Save Quote to Notebook
          </button>
        </section>
      )}

      {/* Sample Preview / Open Library Excerpts */}
      {(sampleText || (olDetail?.excerpts?.length ?? 0) > 0) && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-primary">
              {hasFullAccess ? 'Opening Excerpt' : 'Sample Preview'}
            </h3>
            <button
              type="button"
              onClick={() => setSampleOpen((v) => !v)}
              className="text-xs font-semibold text-accent hover:underline"
            >
              {sampleOpen ? 'Hide' : 'Read sample'}
            </button>
          </div>
          {sampleOpen && (
            <p className="max-w-[68ch] font-serif text-sm leading-[1.85] text-primary">
              {olDetail?.excerpts?.[0] ?? sampleText}
            </p>
          )}
        </section>
      )}

      {/* Table of Contents (LIB-DET-04) */}
      {book.toc && book.toc.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <button
            type="button"
            aria-expanded={tocOpen}
            onClick={() => setTocOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="flex items-center gap-2 text-sm font-bold text-primary">
              <ListTree className="h-4 w-4 text-accent" /> Table of contents ({book.toc.length})
            </span>
            <span className="text-xs font-semibold text-accent">{tocOpen ? 'Hide' : 'Show'}</span>
          </button>
          {tocOpen && (
            <div className="space-y-1 pt-2 text-xs">
              {book.toc.map((entry) => (
                <Link
                  key={`${entry.title}-${entry.page}`}
                  to={hasFullAccess ? `/library/${encodeURIComponent(book.id)}/read?page=${entry.page}` : '#'}
                  className="flex min-h-[40px] items-center justify-between rounded-xl px-3 hover:bg-elevated"
                >
                  <span className="text-primary">{entry.title}</span>
                  <span className="tabular-nums text-secondary">p.{entry.page}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Ratings & Reviews (LIB-COM-01, LIB-COM-02) */}
      <section className="space-y-4 rounded-3xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-primary">Reader reviews ({reviews.length})</h3>
          {avgRating && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning">
              <Star className="h-4 w-4 fill-current" /> {avgRating} / 5
            </span>
          )}
        </div>

        <form onSubmit={handleReviewSubmit} className="space-y-3 rounded-2xl border border-border bg-canvas p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-secondary">Your rating:</span>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                aria-pressed={rating === star}
                onClick={() => setRating(star)}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-elevated"
              >
                <Star
                  className={`h-5 w-5 ${
                    star <= rating ? 'fill-warning text-warning' : 'text-secondary/50'
                  }`}
                />
              </button>
            ))}
          </div>
          <textarea
            value={reviewBody}
            onChange={(e) => setReviewBody(e.target.value)}
            rows={2}
            placeholder="Share a brief reflection to help other readers…"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-primary"
          />
          {reviewError && <p role="alert" className="text-xs text-danger">{reviewError}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
            >
              {myReview ? 'Update review' : 'Post review'}
            </button>
            {myReview && (
              <button
                type="button"
                onClick={() => {
                  deleteBookReview(book.id, currentUserId);
                  setReviews(listBookReviews(book.id));
                  setReviewBody('');
                  showToast('Review deleted');
                }}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-danger/40 px-4 text-xs font-semibold text-danger"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
        </form>

        {reviews.length === 0 ? (
          <p className="text-xs text-secondary">No reviews yet. Be the first to share your thoughts.</p>
        ) : (
          <div className="space-y-2.5">
            {reviews.map((rev) => (
              <article key={rev.id} className="space-y-1.5 rounded-2xl border border-border bg-canvas p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-primary">{rev.author_display}</span>
                    <span className="text-warning">{'★'.repeat(rev.rating)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      reportBookReview(rev, 'Flagged from book detail page');
                      showToast('Review sent to the moderation queue');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-secondary hover:text-warning"
                  >
                    <Flag className="h-3 w-3" /> Report
                  </button>
                </div>
                {rev.body && <p className="leading-relaxed text-secondary">{rev.body}</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Group Reading Schedule (LIB-COM-03) */}
      <section className="space-y-3 rounded-3xl border border-border bg-surface p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-primary">
          <Users className="h-4 w-4 text-accent" /> Group reading
        </h3>
        {groupPlans.length > 0 && (
          <div className="space-y-2 text-xs">
            {groupPlans.map((gp) => (
              <div key={gp.id} className="rounded-2xl border border-border bg-canvas p-3">
                <p className="font-semibold text-primary">{gp.title}</p>
                <p className="text-secondary">
                  {gp.group_name} · Finish by {gp.target_date}
                </p>
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!groupTitle.trim() || !groupDue) return;
            const next = saveGroupReadingPlan({
              id: crypto.randomUUID(),
              group_id: 'fellowship-group',
              group_name: 'Reading Group',
              book_id: book.id,
              title: groupTitle.trim(),
              start_date: new Date().toISOString().slice(0, 10),
              target_date: groupDue,
              milestones: [{ label: 'Finish book', target_page: book.page_count, due_date: groupDue }],
            });
            setGroupPlans(next.filter((p) => p.book_id === book.id));
            setGroupTitle('');
            setGroupDue('');
            showToast('Group reading schedule saved');
          }}
          className="grid gap-2 sm:grid-cols-[1fr,160px,auto]"
        >
          <input
            type="text"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Start a group read (e.g. Lent reading group)…"
            className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-xs text-primary"
          />
          <input
            type="date"
            value={groupDue}
            onChange={(e) => setGroupDue(e.target.value)}
            aria-label="Target finish date"
            className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-xs text-primary"
          />
          <button
            type="submit"
            className="min-h-[42px] rounded-full bg-elevated px-4 text-xs font-semibold text-primary hover:border hover:border-accent"
          >
            Schedule
          </button>
        </form>
      </section>

      {/* Related Books (LIB-DET-05) */}
      {related.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-primary">Related books</h3>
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
                  storeEnabled={STORE_ENABLED}
                  lastReadPage={getReadingProgress(rel.id).last_read_page}
                  onToggleSave={() => {
                    const res = toggleWishlistBook(rel.id);
                    setWishlistIds(res.ids);
                    showToast(res.saved ? `Added "${rel.title}" to Want to read` : 'Removed from shelf');
                  }}
                  onPrimaryAction={() => {
                    if (rel.source_kind === 'openlibrary') navigate(`/library/${encodeURIComponent(rel.id)}`);
                    else if (relAccess) navigate(`/library/${encodeURIComponent(rel.id)}/read`);
                    else if (!STORE_ENABLED || relInBag) navigate(`/library/${encodeURIComponent(rel.id)}`);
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
