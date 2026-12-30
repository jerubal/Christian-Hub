import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Lock,
  NotebookPen,
  Receipt,
  RefreshCw,
  Search,
  Share2,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  canAccessFullBook,
  formatPrice,
  isSignedUrlExpiringSoon,
  truncateExcerpt,
  type BookSummary,
  type OrderRecord,
  type PaymentProviderName,
} from '@christian-hub/shared';
import { PdfCanvasReader } from '../components/PdfCanvasReader';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  cacheEncryptedPaidPdfOffline,
  cacheFreePdfOffline,
  cleanupRevokedPaidPdfCache,
  createCheckoutOrder,
  getCachedPaidPdfBlob,
  getCachedPdfBlob,
  getReadingProgress,
  loadActiveEntitlements,
  loadBookCatalog,
  loadMyOrders,
  removeCachedPaidPdf,
  removeCachedPdf,
  requestSignedPaidPdfUrl,
  saveReadingProgress,
  startCheckoutSession,
} from '../lib/library-store';

type TierFilter = 'free' | 'paid' | 'orders' | 'all';

export function LibraryPage() {
  const { authUser } = useAuth();
  const { theme } = useTheme();
  const { bookId } = useParams<{ bookId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [isSampleData, setIsSampleData] = useState(false);
  const [loading, setLoading] = useState(true);

  // Catalog filters
  const [tier, setTier] = useState<TierFilter>('free');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');

  // Reader & Checkout state
  const [page, setPage] = useState(1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [fontScale, setFontScale] = useState(100);
  const [quoteText, setQuoteText] = useState('');
  const [sampleOpen, setSampleOpen] = useState(false);
  const [provider, setProvider] = useState<PaymentProviderName>('chapa');
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [signedSession, setSignedSession] = useState<{ url: string; expires_at: string | null } | null>(null);
  const [cachedPdfUrl, setCachedPdfUrl] = useState<string | null>(null);
  const [pdfSavedOffline, setPdfSavedOffline] = useState(false);
  const [readerMode, setReaderMode] = useState<'canvas' | 'native'>('canvas');

  const reloadCatalog = useCallback(async () => {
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
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void reloadCatalog();
  }, [reloadCatalog]);

  const activeBook = useMemo(
    () => (bookId ? books.find((b) => b.id === bookId) ?? null : null),
    [books, bookId]
  );

  const hasFullAccess = activeBook ? canAccessFullBook(activeBook.is_free, entitlements, activeBook.id) : false;

  useEffect(() => {
    if (!activeBook) {
      setCachedPdfUrl(null);
      setPdfSavedOffline(false);
      return;
    }
    let objUrl: string | null = null;
    let active = true;
    const loader = activeBook.is_free
      ? getCachedPdfBlob(activeBook.id)
      : hasFullAccess
        ? getCachedPaidPdfBlob(activeBook.id)
        : Promise.resolve(null);

    void loader.then((blob) => {
      if (!active || !blob) {
        if (active) {
          setCachedPdfUrl(null);
          setPdfSavedOffline(false);
        }
        return;
      }
      objUrl = URL.createObjectURL(blob);
      setCachedPdfUrl(objUrl);
      setPdfSavedOffline(true);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [activeBook?.id, activeBook?.is_free, hasFullAccess]);

  useEffect(() => {
    if (!activeBook) return;
    const saved = getReadingProgress(activeBook.id);
    const paramPage = Number(searchParams.get('page') ?? 0);
    const targetPage =
      paramPage >= 1 && paramPage <= activeBook.page_count
        ? paramPage
        : Math.max(1, Math.min(activeBook.page_count, saved.last_read_page));
    setPage(targetPage);
    setBookmarks(saved.bookmarks);
    setQuoteText('');
    setSampleOpen(false);
    setCheckoutNotice(null);
    setCheckoutError(null);
    setSignedSession(null);
  }, [activeBook, searchParams]);

  // Auto-refresh short-lived R2 signed URLs before 15-min expiry (FR-LIB-03)
  const refreshSignedUrl = useCallback(async () => {
    if (!activeBook || activeBook.is_free || !hasFullAccess) return;
    const res = await requestSignedPaidPdfUrl(activeBook.id);
    if (res.error || !res.url) {
      setCheckoutError(res.error ?? 'Unable to issue signed PDF URL.');
      return;
    }
    setSignedSession({ url: res.url, expires_at: res.expires_at });
  }, [activeBook, hasFullAccess]);

  useEffect(() => {
    if (!activeBook || activeBook.is_free || !hasFullAccess) return;
    if (!signedSession || isSignedUrlExpiringSoon(signedSession.expires_at)) {
      void refreshSignedUrl();
    }
    const timer = window.setInterval(() => {
      if (signedSession && isSignedUrlExpiringSoon(signedSession.expires_at)) {
        void refreshSignedUrl();
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [activeBook, hasFullAccess, signedSession, refreshSignedUrl]);

  const updatePage = (nextPage: number) => {
    if (!activeBook) return;
    const clamped = Math.max(1, Math.min(activeBook.page_count, nextPage));
    setPage(clamped);
    void saveReadingProgress(
      {
        book_id: activeBook.id,
        last_read_page: clamped,
        bookmarks,
        updated_at: new Date().toISOString(),
      },
      authUser?.id
    );
  };

  const toggleBookmarkPage = () => {
    if (!activeBook) return;
    const next = bookmarks.includes(page)
      ? bookmarks.filter((p) => p !== page)
      : [...bookmarks, page].sort((a, b) => a - b);
    setBookmarks(next);
    void saveReadingProgress(
      {
        book_id: activeBook.id,
        last_read_page: page,
        bookmarks: next,
        updated_at: new Date().toISOString(),
      },
      authUser?.id
    );
  };

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(books.map((b) => b.category)))],
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (tier === 'free' && !b.is_free) return false;
      if (tier === 'paid' && b.is_free) return false;
      if (category !== 'all' && b.category !== category) return false;
      if (q && !`${b.title} ${b.author} ${b.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [books, tier, category, query]);

  const handleSaveQuoteToNotebook = (sourceText?: string) => {
    if (!activeBook) return;
    const selected = sourceText || window.getSelection()?.toString() || quoteText;
    const excerpt = truncateExcerpt(selected, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
    const params = new URLSearchParams({
      ref: 'book',
      id: activeBook.id,
      page: String(page),
    });
    if (excerpt) params.set('excerpt', excerpt);
    navigate(`/notebook?${params.toString()}`);
  };

  const handleShareQuoteToChat = (sourceText?: string) => {
    if (!activeBook) return;
    const selected = sourceText || window.getSelection()?.toString() || quoteText;
    const params = new URLSearchParams({
      card: 'book_quote',
      title: `${activeBook.title} (p.${page})`,
      excerpt: selected,
      url: `/library/${encodeURIComponent(activeBook.id)}?page=${page}`,
      paid: activeBook.is_free ? '0' : '1',
    });
    navigate(`/community?${params.toString()}`);
  };

  // BOOK DETAIL / READER VIEW (/library/:bookId)
  if (bookId && !loading) {
    if (!activeBook) {
      return (
        <section className="space-y-3 rounded-xl border border-border bg-surface p-6">
          <h2 className="text-xl font-bold">Book not found</h2>
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="text-sm font-medium text-accent underline"
          >
            Back to Library
          </button>
        </section>
      );
    }

    // Paid book without active entitlement: Preview chapter + dual-rail checkout (FR-LIB-05, 06)
    if (!hasFullAccess) {
      const sampleText = activeBook.sample_pages?.[0];
      return (
        <section className="space-y-5">
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Bookstore
          </button>

          <div className="space-y-4 rounded-xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                  <Lock className="h-3 w-3" /> Paid Bookstore · {formatPrice(activeBook.price_cents, activeBook.currency)}
                </span>
                <h2 className="text-2xl font-bold">{activeBook.title}</h2>
                <p className="text-sm text-secondary">{activeBook.author} · {activeBook.page_count} pages</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-secondary">{activeBook.description}</p>

            {/* Sample / Preview Chapter (FR-LIB-06) */}
            {sampleText && (
              <div className="space-y-2 rounded-lg border border-border bg-canvas p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-accent">
                    Free Sample Preview
                  </span>
                  <button
                    type="button"
                    onClick={() => setSampleOpen((v) => !v)}
                    className="text-xs font-medium text-accent underline"
                  >
                    {sampleOpen ? 'Hide Preview' : 'Read Sample Chapter'}
                  </button>
                </div>
                {sampleOpen && (
                  <p className="font-serif text-sm leading-relaxed">{sampleText}</p>
                )}
              </div>
            )}

            {/* Dual-Rail Payment Selector (Chapa + Stripe) */}
            <fieldset className="space-y-2 pt-2">
              <legend className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Choose Payment Method
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['chapa', 'Chapa (ETB / Telebirr / Local Cards)'],
                    ['stripe', 'Stripe (Global Credit / Debit Cards)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={provider === id}
                    onClick={() => setProvider(id)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold ${
                      provider === id
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border bg-canvas text-primary'
                    }`}
                  >
                    <CreditCard className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <button
              type="button"
              onClick={async () => {
                setCheckoutError(null);
                setCheckoutNotice(null);
                const res = await createCheckoutOrder({
                  book: activeBook,
                  provider,
                  userId: authUser?.id,
                });
                if (res.error) setCheckoutError(res.error);
                else if (res.order) {
                  const sessionRes = await startCheckoutSession({
                    orderId: res.order.id,
                    provider,
                  });
                  if (sessionRes.error) {
                    setCheckoutError(sessionRes.error);
                  } else if (sessionRes.checkout_url && sessionRes.checkout_url.startsWith('https://')) {
                    window.location.assign(sessionRes.checkout_url);
                    return;
                  } else {
                    setCheckoutNotice(res.note);
                  }
                  await reloadCatalog();
                }
              }}
              className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink"
            >
              Create Order ({formatPrice(activeBook.price_cents, activeBook.currency)})
            </button>

            <p className="text-[11px] text-secondary">
              Full books unlock only after verified payment confirmation and stream via short-lived secure links. Mobile app-store editions use platform-approved billing rules.
            </p>

            {checkoutNotice && (
              <p role="status" className="rounded-lg bg-answered/10 p-3 text-xs text-answered">
                {checkoutNotice}
              </p>
            )}
            {checkoutError && (
              <p role="alert" className="rounded-lg bg-danger/10 p-3 text-xs text-danger">
                {checkoutError}
              </p>
            )}
          </div>
        </section>
      );
    }

    const activePdfUrl = activeBook.is_free
      ? (cachedPdfUrl ?? activeBook.pdf_url)
      : (cachedPdfUrl ?? signedSession?.url ?? null);
    const iframeThemeClass =
      theme === 'dark'
        ? 'invert hue-rotate-180'
        : theme === 'sepia'
          ? 'sepia-[.35]'
          : '';
    const sampleText = activeBook.sample_pages?.[page - 1];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Catalog
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {activeBook.is_free && activeBook.pdf_url && (
              <button
                type="button"
                onClick={async () => {
                  if (pdfSavedOffline) {
                    await removeCachedPdf(activeBook.id);
                    setCachedPdfUrl(null);
                    setPdfSavedOffline(false);
                  } else {
                    const res = await cacheFreePdfOffline(activeBook.id, activeBook.pdf_url!);
                    if (res.ok) {
                      const blob = await getCachedPdfBlob(activeBook.id);
                      if (blob) {
                        setCachedPdfUrl(URL.createObjectURL(blob));
                        setPdfSavedOffline(true);
                      }
                    } else {
                      setCheckoutError(res.error ?? 'Offline caching failed.');
                    }
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  pdfSavedOffline
                    ? 'border-answered/50 text-answered'
                    : 'border-border bg-surface'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                {pdfSavedOffline ? 'Saved Offline' : 'Save Offline'}
              </button>
            )}
            {!activeBook.is_free && hasFullAccess && (signedSession?.url || pdfSavedOffline) && (
              <button
                type="button"
                onClick={async () => {
                  if (pdfSavedOffline) {
                    await removeCachedPaidPdf(activeBook.id);
                    setCachedPdfUrl(null);
                    setPdfSavedOffline(false);
                  } else if (signedSession?.url) {
                    const res = await cacheEncryptedPaidPdfOffline(activeBook.id, signedSession.url);
                    if (res.ok) {
                      const blob = await getCachedPaidPdfBlob(activeBook.id);
                      if (blob) {
                        setCachedPdfUrl(URL.createObjectURL(blob));
                        setPdfSavedOffline(true);
                      }
                    } else {
                      setCheckoutError(res.error ?? 'Encrypted offline caching failed.');
                    }
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  pdfSavedOffline
                    ? 'border-answered/50 text-answered'
                    : 'border-border bg-surface'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                {pdfSavedOffline ? 'Encrypted Offline' : 'Save Offline (Encrypted)'}
              </button>
            )}
            {!activeBook.is_free && (
              <button
                type="button"
                onClick={() => void refreshSignedUrl()}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh URL
              </button>
            )}
            {activePdfUrl && (
              <button
                type="button"
                onClick={() => setReaderMode((m) => (m === 'canvas' ? 'native' : 'canvas'))}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium"
              >
                {readerMode === 'canvas' ? 'Native Viewer' : 'Canvas Reader'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleBookmarkPage}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                bookmarks.includes(page)
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-border bg-surface'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {bookmarks.includes(page) ? 'Bookmarked' : 'Bookmark Page'}
            </button>
            <div className="flex items-center rounded-lg border border-border bg-surface">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setFontScale((s) => Math.max(85, s - 15))}
                className="px-2 py-1 text-xs font-bold"
              >
                A-
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setFontScale((s) => Math.min(200, s + 15))}
                className="border-l border-border px-2 py-1 text-xs font-bold"
              >
                A+
              </button>
            </div>
          </div>
        </div>

        <header className="space-y-1">
          <h2 className="text-xl font-bold">{activeBook.title}</h2>
          <p className="text-xs text-secondary">
            {activeBook.author} · Page {page} of {activeBook.page_count} (auto-synced)
            {signedSession?.expires_at
              ? ` · Signed URL expires ${new Date(signedSession.expires_at).toLocaleTimeString()}`
              : ''}
          </p>
        </header>

        {checkoutError && (
          <p role="alert" className="rounded-lg bg-danger/10 p-3 text-xs text-danger">
            {checkoutError}
          </p>
        )}

        {!activeBook.has_text_layer && (
          <div role="status" className="rounded-xl bg-warning/10 p-3 text-xs text-warning">
            Text selection isn&apos;t available for this book because it contains scanned images.
          </div>
        )}

        {activePdfUrl ? (
          readerMode === 'canvas' ? (
            <PdfCanvasReader
              url={activePdfUrl}
              page={page}
              scalePercent={fontScale}
              theme={theme}
              onPageChange={updatePage}
              onFallbackNative={() => setReaderMode('native')}
              onTextSelect={(txt) => setQuoteText(txt)}
            />
          ) : (
            <iframe
              title={activeBook.title}
              src={`${activePdfUrl}#page=${page}${activeBook.is_free ? '' : '&toolbar=0'}`}
              className={`h-[68vh] w-full rounded-xl border border-border bg-surface ${iframeThemeClass}`}
            />
          )
        ) : (
          <article
            className="min-h-[260px] rounded-xl border border-border bg-surface p-6 font-serif leading-[1.8]"
            style={{ fontSize: `${fontScale}%` }}
          >
            <p className="max-w-[70ch]">
              {sampleText ?? 'End of sample preview. Publish the full PDF in Cloudflare R2 to stream via byte-range requests.'}
            </p>
          </article>
        )}

        {/* Page scrubber */}
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => updatePage(page - 1)}
            className="rounded-lg border border-border p-2 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="range"
            aria-label="Scrub pages"
            min={1}
            max={Math.max(1, activeBook.page_count)}
            value={page}
            onChange={(e) => updatePage(Number(e.target.value))}
            className="flex-1 accent-accent"
          />
          <span className="text-xs font-semibold tabular-nums">
            {page}/{activeBook.page_count}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= activeBook.page_count}
            onClick={() => updatePage(page + 1)}
            className="rounded-lg border border-border p-2 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Save / Share Quote */}
        {activeBook.has_text_layer && (
          <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
              Save or Share Quote (Page {page})
            </h3>
            <textarea
              value={quoteText}
              onChange={(e) => setQuoteText(e.target.value)}
              rows={2}
              placeholder="Paste or select text from the page above…"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSaveQuoteToNotebook()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
              >
                <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
              </button>
              <button
                type="button"
                onClick={() => handleShareQuoteToChat()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 px-3 py-2 text-xs font-semibold text-accent"
              >
                <Share2 className="h-3.5 w-3.5" /> Share to Chat
              </button>
              {sampleText && (
                <button
                  type="button"
                  onClick={() => handleSaveQuoteToNotebook(sampleText)}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-canvas"
                >
                  Save Current Excerpt
                </button>
              )}
            </div>
          </section>
        )}

        {bookmarks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-secondary">Bookmarked pages:</span>
            {bookmarks.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => updatePage(p)}
                className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-medium hover:border-accent"
              >
                p.{p}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // CATALOG & ORDERS VIEW (/library)
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">PDF Bookstore &amp; Library</h2>
        <p className="text-xs text-secondary">
          Free Classics, Paid Bookstore (Chapa + Stripe dual-rail, 15m R2 signed URLs), and order
          history.
        </p>
      </div>

      {isSampleData && (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Showing preview catalog until PDFs and live payment provider keys are connected.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['free', 'Free Classics'],
            ['all', 'My Library'],
            ['paid', 'Paid (Preview)'],
            ['orders', `Orders (${orders.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tier === id}
            onClick={() => setTier(id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${
              tier === id ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface text-secondary'
            }`}
          >
            {label}
          </button>
        ))}

        {tier !== 'orders' && (
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All categories' : cat}
              </option>
            ))}
          </select>
        )}
      </div>

      {tier === 'paid' && (
        <div role="status" className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
          Bookstore preview only — live checkout and purchases remain disabled until billing and publisher agreements are approved.
        </div>
      )}

      {tier === 'orders' ? (
        <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Receipt className="h-4 w-4 text-accent" /> Order History &amp; Receipts
          </h3>
          {orders.length === 0 ? (
            <p className="py-4 text-xs text-secondary">No bookstore orders yet.</p>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold">{ord.book_title}</p>
                  <p className="text-secondary">
                    {ord.provider.toUpperCase()} · {ord.created_at.slice(0, 10)} ·{' '}
                    <code>{ord.id.slice(0, 8)}</code>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{formatPrice(ord.total_cents, ord.currency)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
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
      ) : (
        <>
          <label className="relative block max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-secondary" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles or authors…"
              className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm text-primary"
            />
          </label>

          {loading ? (
            <p className="py-8 text-center text-sm text-secondary">Loading catalog…</p>
          ) : filteredBooks.length === 0 ? (
            <p className="rounded-xl border border-border bg-surface p-5 text-sm text-secondary">
              No books matched your filters.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBooks.map((book) => {
                const prog = getReadingProgress(book.id);
                const owned = entitlements.has(book.id);
                return (
                  <article
                    key={book.id}
                    className="flex flex-col rounded-xl border border-border bg-surface p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          book.is_free || owned
                            ? 'bg-answered/15 text-answered'
                            : 'bg-warning/15 text-warning'
                        }`}
                      >
                        {book.is_free
                          ? 'Free'
                          : owned
                            ? 'Owned'
                            : formatPrice(book.price_cents, book.currency)}
                      </span>
                      <span className="text-[11px] text-secondary">{book.category}</span>
                    </div>
                    <h3 className="text-sm font-bold leading-snug">{book.title}</h3>
                    <p className="text-xs text-secondary">{book.author}</p>
                    <p className="line-clamp-2 flex-1 text-xs text-secondary">{book.description}</p>
                    <div className="flex items-center justify-between pt-2">
                      <span className="text-[11px] text-secondary">
                        {book.page_count}p
                        {(book.is_free || owned) && prog.last_read_page > 1
                          ? ` · p.${prog.last_read_page}`
                          : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/library/${encodeURIComponent(book.id)}`)}
                        className="rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink"
                      >
                        {book.is_free || owned
                          ? prog.last_read_page > 1
                            ? 'Resume'
                            : 'Read'
                          : 'Preview / Buy'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
