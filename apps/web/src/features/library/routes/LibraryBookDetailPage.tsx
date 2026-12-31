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
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  estimateReadingTimeLabel,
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
import { ProgressBar } from '../components/ProgressBar';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import { ShelfPickerMenu } from '../components/ShelfPickerMenu';
import {
  LIBRARY_STATE_CHANGED,
  REVIEWS_ENABLED,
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
  listOfflineBookIds,
  loadOpenLibraryWorkMetadata,
  removeFromBookBag,
  reportBookReview,
  saveBookReview,
  setBookShelfStatus,
  toggleWishlistBook,
} from '../data/library-repository';
import { LibraryReaderView } from '../reader/LibraryReaderView';

/**
 * Reading Room Book Page (`/library/:bookId`) & Reader route (`/library/:bookId/read`).
 * Follows SRS §14.2 sketch:
 * - < Back                                       [Share]
 * - Large cover + serif title + author + "180 pages · about 3 hours"
 * - Strictly ONE main action (Read / Resume / Preview / Read on Open Library / Buy in P3)
 * - Quiet secondary actions: Save offline · Add to shelf
 * - "Why read this" (curator's two plain sentences)
 * - About · Contents · Rights and source (incl. full Open Library metadata!)
 * - Related books
 * - Reviews intentionally held back until REVIEWS_ENABLED=true (§15.4)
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

  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const dlAbortRef = useRef<AbortController | null>(null);

  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const currentUserId = authUser?.id ?? 'guest-local';
  const currentUserName = authUser?.email?.split('@')[0] ?? 'Member';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  const refreshLocal = useCallback(async () => {
    setWishlistIds(getWishlistIds());
    setBagItems(getBagItems());
    if (bookId) {
      setShelfStatusState(getBookShelfStatus(bookId));
      setReviews(listBookReviews(bookId));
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

  // SRS §3 redirect strictly AFTER all hooks so React hook order never changes
  if (!forceRead && bookId && searchParams.has('page')) {
    const targetPage = encodeURIComponent(searchParams.get('page') ?? '1');
    return <Navigate to={`/library/${encodeURIComponent(bookId)}/read?page=${targetPage}`} replace />;
  }

  if (loading) {
    return (
      <ReadingRoomShell>
        <LibrarySkeleton variant="detail" />
      </ReadingRoomShell>
    );
  }

  if (!book) {
    return (
      <ReadingRoomShell>
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-8 text-center">
          <h2 className="font-serif text-xl font-bold text-primary">Book not found</h2>
          <p className="text-xs text-secondary">This title may have been removed or unpublished.</p>
          <Link to="/library" className="inline-flex min-h-[44px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
            Back to Library
          </Link>
        </section>
      </ReadingRoomShell>
    );
  }

  // Reader route (/library/:bookId/read)
  if (forceRead) {
    if (!hasFullAccess || book.source_kind === 'openlibrary') {
      return (
        <ReadingRoomShell>
          <LibraryNoAccessState
            title={book.title}
            reason={
              book.source_kind === 'openlibrary'
                ? 'This title uses Open Library catalog metadata. Open its detail page to view reading availability.'
                : 'This edition is currently a preview listing while the bookstore is disabled.'
            }
            onPreview={() => navigate(`/library/${encodeURIComponent(book.id)}`)}
          />
        </ReadingRoomShell>
      );
    }
    return <LibraryReaderView book={book} onOfflineChanged={() => void refreshLocal()} />;
  }

  const prog = getReadingProgress(book.id);
  const readingTime = estimateReadingTimeLabel(book.page_count);
  const isOl = book.source_kind === 'openlibrary';
  const inBag = bagItems.some((it) => it.book.id === book.id);
  const isOfflineSaved = offlineIds.has(book.id);
  const sampleText = olDetail?.excerpts?.[0] ?? book.sample_pages?.[0];
  const myReview = reviews.find((r) => r.user_id === currentUserId) ?? null;

  const handleSaveOffline = async () => {
    if (isOfflineSaved) {
      await removeCachedPdf(book.id);
      await refreshLocal();
      showToast('Removed offline copy');
      return;
    }
    if (!book.pdf_url) {
      showToast('This edition is already saved as a built-in excerpt offline.');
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
    <ReadingRoomShell>
      <div className="space-y-8">
        {isOffline && <LibraryOfflineBanner />}

        {/* Top Bar: < Back                                 [Share] (§14.2) */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/library"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-accent hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div className="flex items-center gap-2">
            {STORE_ENABLED && (
              <button
                type="button"
                onClick={() => setBagOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                <ShoppingBag className="h-4 w-4 text-accent" /> Bag ({bagItems.length})
              </button>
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
        </div>

        {/* Hero Book Layout: Centered on phone, Cover+Actions left / Details right on desktop (§6.1, §14.2) */}
        <section className="grid gap-7 lg:grid-cols-[240px,1fr] lg:items-start">
          <div className="mx-auto w-full max-w-[220px] space-y-4 lg:mx-0 lg:max-w-none">
            <BookCover
              title={book.title}
              author={book.author}
              publishYear={book.publish_year}
              coverUrl={book.cover_url ? book.cover_url.replace('-M.jpg', '-L.jpg') : null}
              theme={book.cover_theme}
              size="lg"
            />

            {/* Strictly ONE clear main action button (§13.1, §14.2) */}
            {isOl ? (
              book.openlibrary_key ? (
                <a
                  href={`https://openlibrary.org${book.openlibrary_key}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink rr-motion hover:opacity-90"
                >
                  <BookOpen className="h-4 w-4" />
                  {book.ia_id || book.ebook_access === 'public'
                    ? 'Read on Open Library'
                    : 'View on Open Library'}
                </a>
              ) : null
            ) : hasFullAccess ? (
              <button
                type="button"
                onClick={() => navigate(`/library/${encodeURIComponent(book.id)}/read`)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink rr-motion hover:opacity-90"
              >
                <BookOpen className="h-4 w-4" />
                {prog.last_read_page > 1 ? 'Resume' : 'Read'}
              </button>
            ) : STORE_ENABLED ? (
              <button
                type="button"
                onClick={() => {
                  if (inBag) setBagOpen(true);
                  else {
                    const res = addToBookBag(book);
                    setBagItems(res.items);
                    showToast(`Added “${book.title}” to your bag`);
                  }
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink rr-motion hover:opacity-90"
              >
                <ShoppingBag className="h-4 w-4" />
                {inBag ? 'View bag' : `Buy · ${formatPrice(book.price_cents, book.currency)}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSampleOpen(true)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink rr-motion hover:opacity-90"
              >
                <BookOpen className="h-4 w-4" /> Preview
              </button>
            )}

            {/* Quiet secondary controls below main button: Save offline + Add to shelf */}
            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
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
                  Cancel ({downloadPct}%)
                </button>
              ) : (
                book.is_free && !isOl && (
                  <button
                    type="button"
                    onClick={() => void handleSaveOffline()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
                  >
                    <Download className="h-4 w-4 text-accent" />
                    {isOfflineSaved
                      ? 'Saved offline'
                      : `Save offline${book.file_size_bytes ? ` · ${formatBytes(book.file_size_bytes)}` : ''}`}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Right Column: Title, Reading Time, Progress, Why Read This, About, Contents, Rights */}
          <div className="space-y-6">
            <header className="space-y-2 text-center lg:text-left">
              <h2 className="font-serif text-3xl font-bold leading-tight tracking-tight text-primary sm:text-4xl">
                {book.title}
              </h2>
              {olDetail?.subtitle && (
                <p className="font-serif text-base italic text-secondary">{olDetail.subtitle}</p>
              )}
              <p className="text-sm font-medium text-secondary">{book.author}</p>
              <p className="text-xs text-secondary tabular-nums">
                {book.page_count > 0 ? `${book.page_count} pages` : ''}
                {book.page_count > 0 && readingTime ? ` · ${readingTime}` : ''}
                {book.language ? ` · ${book.language === 'am' ? 'አማርኛ' : book.language.toUpperCase()}` : ''}
                {book.rating_average && book.rating_average > 0
                  ? ` · ★ ${book.rating_average.toFixed(1)}`
                  : ''}
              </p>
            </header>

            {!isOl && hasFullAccess && prog.last_read_page > 1 && (
              <ProgressBar
                currentPage={prog.last_read_page}
                totalPages={book.page_count}
                className="max-w-md"
              />
            )}

            {/* "Why read this" — Curator's two plain sentences (§13.1, §14.2) */}
            {book.why_read_this && (
              <section className="space-y-1.5 rounded-2xl border border-accent/25 bg-surface p-5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                  Why read this
                </h3>
                <p className="max-w-[64ch] text-sm leading-relaxed text-primary">
                  {book.why_read_this}
                </p>
              </section>
            )}

            {/* About */}
            <section className="space-y-2">
              <h3 className="font-serif text-base font-bold text-primary">About</h3>
              <p className="max-w-[66ch] text-sm leading-relaxed text-secondary">
                {olDetail?.description || book.description}
              </p>
              {(olDetail?.subjects?.length || book.topics?.length) ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(olDetail?.subjects?.length ? olDetail.subjects : book.topics ?? [])
                    .slice(0, 12)
                    .map((topic) => (
                      <Link
                        key={topic}
                        to={`/library/search?q=${encodeURIComponent(topic)}`}
                        className="rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-medium text-secondary hover:border-accent hover:text-primary"
                      >
                        {topic}
                      </Link>
                    ))}
                </div>
              ) : null}
            </section>

            {/* Sample excerpt */}
            {sampleText && (
              <section className="space-y-2 rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif text-sm font-bold text-primary">
                    {hasFullAccess && !isOl ? 'Opening excerpt' : 'Sample preview'}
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
                  <p className="max-w-[64ch] font-serif text-sm leading-[1.9] text-primary">
                    {sampleText}
                  </p>
                )}
              </section>
            )}

            {/* Featured quote -> Save to Notebook */}
            {book.featured_quote && (
              <section className="space-y-3 border-l-2 border-accent pl-4">
                <blockquote className="font-serif text-base italic leading-relaxed text-primary">
                  “{book.featured_quote}”
                </blockquote>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {book.featured_scripture && (
                    <span className="text-secondary">{book.featured_scripture}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const excerpt = truncateExcerpt(book.featured_quote!, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
                      const params = new URLSearchParams({ ref: 'book', id: book.id, page: '1', excerpt });
                      navigate(`/notebook?${params.toString()}`);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-accent hover:underline"
                  >
                    <NotebookPen className="h-3.5 w-3.5" /> Save quote to Notebook
                  </button>
                </div>
              </section>
            )}

            {/* Contents */}
            {book.toc && book.toc.length > 0 && (
              <section className="rounded-2xl border border-border bg-surface p-5">
                <button
                  type="button"
                  aria-expanded={tocOpen}
                  onClick={() => setTocOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-2 font-serif text-sm font-bold text-primary">
                    <ListTree className="h-4 w-4 text-accent" /> Contents ({book.toc.length})
                  </span>
                  <span className="text-xs font-semibold text-accent">
                    {tocOpen ? 'Hide' : 'Show'}
                  </span>
                </button>
                {tocOpen && (
                  <div className="mt-3 space-y-1 text-xs">
                    {book.toc.map((entry) => (
                      <Link
                        key={`${entry.title}-${entry.page}`}
                        to={hasFullAccess && !isOl ? `/library/${encodeURIComponent(book.id)}/read?page=${entry.page}` : '#'}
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

            {/* Rights and source (incl. full Open Library metadata) */}
            <section className="space-y-3 border-t border-border pt-5">
              <h3 className="font-serif text-base font-bold text-primary">Rights and source</h3>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <dt className="text-secondary">Year</dt>
                  <dd className="mt-0.5 font-medium text-primary tabular-nums">
                    {olDetail?.first_publish_date ?? book.publish_year ?? '—'}
                  </dd>
                </div>
                {isOl ? (
                  <>
                    <div>
                      <dt className="text-secondary">Editions</dt>
                      <dd className="mt-0.5 font-medium text-primary tabular-nums">
                        {book.edition_count ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-secondary">Publisher</dt>
                      <dd className="mt-0.5 font-medium text-primary">{book.publisher ?? '—'}</dd>
                    </div>
                    {book.isbn && (
                      <div>
                        <dt className="text-secondary">ISBN</dt>
                        <dd className="mt-0.5 font-medium text-primary tabular-nums">{book.isbn}</dd>
                      </div>
                    )}
                    {book.ebook_access && (
                      <div>
                        <dt className="text-secondary">Access</dt>
                        <dd className="mt-0.5 font-medium capitalize text-primary">
                          {book.ebook_access.replace(/_/g, ' ')}
                        </dd>
                      </div>
                    )}
                    {book.openlibrary_key && (
                      <div>
                        <dt className="text-secondary">Catalog ID</dt>
                        <dd className="mt-0.5 font-medium text-primary">
                          {book.openlibrary_key.replace('/works/', '')}
                        </dd>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <dt className="text-secondary">File size</dt>
                      <dd className="mt-0.5 font-medium text-primary tabular-nums">
                        {book.file_size_bytes ? formatBytes(book.file_size_bytes) : 'Built-in'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-secondary">License</dt>
                      <dd className="mt-0.5 font-medium capitalize text-primary">
                        {(book.license_type ?? 'public_domain').replace(/_/g, ' ')}
                      </dd>
                    </div>
                  </>
                )}
                <div className="col-span-2 sm:col-span-4">
                  <dt className="text-secondary">Attribution</dt>
                  <dd className="mt-0.5 font-medium text-primary">
                    {book.attribution ?? 'Public Domain'}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </section>

        {/* Reviews intentionally held back until REVIEWS_ENABLED=true (§15.4) */}
        {REVIEWS_ENABLED && (
          <section className="space-y-4 border-t border-border pt-6">
            <h3 className="font-serif text-lg font-bold text-primary">
              Reader reviews ({reviews.length})
            </h3>
            <form onSubmit={handleReviewSubmit} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} stars`}
                    onClick={() => setRating(star)}
                    className="flex h-10 w-10 items-center justify-center"
                  >
                    <Star className={`h-5 w-5 ${star <= rating ? 'fill-warning text-warning' : 'text-secondary/50'}`} />
                  </button>
                ))}
              </div>
              <textarea
                value={reviewBody}
                onChange={(e) => setReviewBody(e.target.value)}
                rows={2}
                placeholder="Share a brief reflection…"
                className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-primary"
              />
              {reviewError && <p role="alert" className="text-xs text-danger">{reviewError}</p>}
              <div className="flex gap-2">
                <button type="submit" className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
                  {myReview ? 'Update review' : 'Post review'}
                </button>
                {myReview && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteBookReview(book.id, currentUserId);
                      setReviews(listBookReviews(book.id));
                      setReviewBody('');
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-danger/40 px-4 text-xs font-semibold text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>
            </form>
            {reviews.map((rev) => (
              <article key={rev.id} className="space-y-1 rounded-2xl border border-border bg-surface p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-primary">
                    {rev.author_display} · <span className="text-warning">{'★'.repeat(rev.rating)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      reportBookReview(rev, 'Flagged from book page');
                      showToast('Review reported');
                    }}
                    className="inline-flex items-center gap-1 text-secondary hover:text-warning"
                  >
                    <Flag className="h-3 w-3" /> Report
                  </button>
                </div>
                {rev.body && <p className="text-secondary">{rev.body}</p>}
              </article>
            ))}
          </section>
        )}

        {/* Related Books */}
        {related.length > 0 && (
          <section className="space-y-3 border-t border-border pt-6">
            <h3 className="font-serif text-lg font-bold text-primary">Related books</h3>
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4">
              {related.map((rel) => (
                <BookCard
                  key={rel.id}
                  book={rel}
                  owned={entitlements.has(rel.id)}
                  saved={wishlistIds.includes(rel.id)}
                  offline={offlineIds.has(rel.id)}
                  inBag={bagItems.some((it) => it.book.id === rel.id)}
                  storeEnabled={STORE_ENABLED}
                  lastReadPage={getReadingProgress(rel.id).last_read_page}
                  onToggleSave={() => {
                    const res = toggleWishlistBook(rel.id);
                    setWishlistIds(res.ids);
                    showToast(res.saved ? `Saved “${rel.title}”` : 'Removed from shelf');
                  }}
                  onPrimaryAction={() =>
                    rel.source_kind === 'openlibrary'
                      ? navigate(`/library/${encodeURIComponent(rel.id)}`)
                      : navigate(`/library/${encodeURIComponent(rel.id)}/read`)
                  }
                />
              ))}
            </div>
          </section>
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
