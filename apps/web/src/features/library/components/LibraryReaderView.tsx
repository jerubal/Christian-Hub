import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  NotebookPen,
  RefreshCw,
  Share2,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  isSignedUrlExpiringSoon,
  truncateExcerpt,
  type BookSummary,
} from '@christian-hub/shared';
import { PdfCanvasReader } from '../../../components/PdfCanvasReader';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import {
  cacheEncryptedPaidPdfOffline,
  cacheFreePdfOffline,
  getCachedPaidPdfBlob,
  getCachedPdfBlob,
  getReadingProgress,
  removeCachedPaidPdf,
  removeCachedPdf,
  requestSignedPaidPdfUrl,
  saveReadingProgress,
} from '../../../lib/library-store';

/**
 * Distraction-free PDF & excerpt reader preserving offline caching, encrypted paid offline
 * storage, auto-refreshing signed links, page scrubbing, bookmarks, and Notebook/Chat quote sharing.
 */
export function LibraryReaderView({
  book,
  onOfflineChanged,
}: {
  book: BookSummary;
  onOfflineChanged?: () => void;
}) {
  const { authUser } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [fontScale, setFontScale] = useState(105);
  const [quoteText, setQuoteText] = useState('');
  const [readerError, setReaderError] = useState<string | null>(null);
  const [signedSession, setSignedSession] = useState<{ url: string; expires_at: string | null } | null>(null);
  const [cachedPdfUrl, setCachedPdfUrl] = useState<string | null>(null);
  const [pdfSavedOffline, setPdfSavedOffline] = useState(false);
  const [readerMode, setReaderMode] = useState<'canvas' | 'native'>('canvas');

  useEffect(() => {
    const saved = getReadingProgress(book.id);
    const paramPage = Number(searchParams.get('page') ?? 0);
    const initial =
      paramPage >= 1 && paramPage <= book.page_count
        ? paramPage
        : Math.max(1, Math.min(book.page_count, saved.last_read_page));
    setPage(initial);
    setBookmarks(saved.bookmarks);
    setQuoteText('');
    setReaderError(null);
    setSignedSession(null);
  }, [book.id, book.page_count, searchParams]);

  useEffect(() => {
    let objUrl: string | null = null;
    let active = true;
    const loader = book.is_free ? getCachedPdfBlob(book.id) : getCachedPaidPdfBlob(book.id);
    void loader.then((blob) => {
      if (!active) return;
      if (!blob) {
        setCachedPdfUrl(null);
        setPdfSavedOffline(false);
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
  }, [book.id, book.is_free]);

  const refreshSignedUrl = useCallback(async () => {
    if (book.is_free) return;
    const res = await requestSignedPaidPdfUrl(book.id);
    if (res.error || !res.url) {
      setReaderError(res.error ?? 'Unable to refresh secure reading link.');
      return;
    }
    setSignedSession({ url: res.url, expires_at: res.expires_at });
  }, [book.id, book.is_free]);

  useEffect(() => {
    if (book.is_free) return;
    if (!signedSession || isSignedUrlExpiringSoon(signedSession.expires_at)) {
      void refreshSignedUrl();
    }
    const timer = window.setInterval(() => {
      if (signedSession && isSignedUrlExpiringSoon(signedSession.expires_at)) {
        void refreshSignedUrl();
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [book.is_free, signedSession, refreshSignedUrl]);

  const updatePage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(book.page_count, nextPage));
    setPage(clamped);
    void saveReadingProgress(
      {
        book_id: book.id,
        last_read_page: clamped,
        bookmarks,
        updated_at: new Date().toISOString(),
      },
      authUser?.id
    );
  };

  const toggleBookmarkPage = () => {
    const next = bookmarks.includes(page)
      ? bookmarks.filter((p) => p !== page)
      : [...bookmarks, page].sort((a, b) => a - b);
    setBookmarks(next);
    void saveReadingProgress(
      {
        book_id: book.id,
        last_read_page: page,
        bookmarks: next,
        updated_at: new Date().toISOString(),
      },
      authUser?.id
    );
  };

  const handleSaveQuoteToNotebook = (sourceText?: string) => {
    const selected = sourceText || window.getSelection()?.toString() || quoteText;
    const excerpt = truncateExcerpt(selected, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
    const params = new URLSearchParams({
      ref: 'book',
      id: book.id,
      page: String(page),
    });
    if (excerpt) params.set('excerpt', excerpt);
    navigate(`/notebook?${params.toString()}`);
  };

  const handleShareQuoteToChat = (sourceText?: string) => {
    const selected = sourceText || window.getSelection()?.toString() || quoteText;
    const params = new URLSearchParams({
      card: 'book_quote',
      title: `${book.title} (p.${page})`,
      excerpt: selected,
      url: `/library/${encodeURIComponent(book.id)}/read?page=${page}`,
      paid: book.is_free ? '0' : '1',
    });
    navigate(`/community?${params.toString()}`);
  };

  const activePdfUrl = book.is_free ? (cachedPdfUrl ?? book.pdf_url) : (cachedPdfUrl ?? signedSession?.url ?? null);
  const iframeThemeClass =
    theme === 'dark' ? 'invert hue-rotate-180' : theme === 'sepia' ? 'sepia-[.35]' : '';
  const sampleText = book.sample_pages?.[page - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs font-semibold">
          <Link to={`/library/${encodeURIComponent(book.id)}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Book Details
          </Link>
          <span className="text-border">|</span>
          <Link to="/library" className="text-secondary hover:text-primary">
            All Books
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {book.is_free && book.pdf_url && (
            <button
              type="button"
              onClick={async () => {
                if (pdfSavedOffline) {
                  await removeCachedPdf(book.id);
                  setCachedPdfUrl(null);
                  setPdfSavedOffline(false);
                } else {
                  const res = await cacheFreePdfOffline(book.id, book.pdf_url!);
                  if (res.ok) {
                    const blob = await getCachedPdfBlob(book.id);
                    if (blob) {
                      setCachedPdfUrl(URL.createObjectURL(blob));
                      setPdfSavedOffline(true);
                    }
                  } else {
                    setReaderError(res.error ?? 'Offline download failed.');
                  }
                }
                onOfflineChanged?.();
              }}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-medium ${
                pdfSavedOffline ? 'border-answered/50 text-answered' : 'border-border bg-surface'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              {pdfSavedOffline ? 'Saved Offline' : 'Save Offline'}
            </button>
          )}

          {!book.is_free && (signedSession?.url || pdfSavedOffline) && (
            <button
              type="button"
              onClick={async () => {
                if (pdfSavedOffline) {
                  await removeCachedPaidPdf(book.id);
                  setCachedPdfUrl(null);
                  setPdfSavedOffline(false);
                } else if (signedSession?.url) {
                  const res = await cacheEncryptedPaidPdfOffline(book.id, signedSession.url);
                  if (res.ok) {
                    const blob = await getCachedPaidPdfBlob(book.id);
                    if (blob) {
                      setCachedPdfUrl(URL.createObjectURL(blob));
                      setPdfSavedOffline(true);
                    }
                  } else {
                    setReaderError(res.error ?? 'Encrypted offline caching failed.');
                  }
                }
                onOfflineChanged?.();
              }}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-medium ${
                pdfSavedOffline ? 'border-answered/50 text-answered' : 'border-border bg-surface'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              {pdfSavedOffline ? 'Saved Offline' : 'Save Offline (Encrypted)'}
            </button>
          )}

          {!book.is_free && (
            <button
              type="button"
              onClick={() => void refreshSignedUrl()}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-border bg-surface px-3 text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh Link
            </button>
          )}

          {activePdfUrl && (
            <button
              type="button"
              onClick={() => setReaderMode((m) => (m === 'canvas' ? 'native' : 'canvas'))}
              className="min-h-[36px] rounded-full border border-border bg-surface px-3 text-xs font-medium"
            >
              {readerMode === 'canvas' ? 'Native Viewer' : 'Canvas Reader'}
            </button>
          )}

          <button
            type="button"
            aria-pressed={bookmarks.includes(page)}
            onClick={toggleBookmarkPage}
            className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-semibold ${
              bookmarks.includes(page)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border bg-surface text-primary'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${bookmarks.includes(page) ? 'fill-current' : ''}`} />
            {bookmarks.includes(page) ? 'Bookmarked' : 'Bookmark'}
          </button>

          <div className="flex items-center overflow-hidden rounded-full border border-border bg-surface">
            <button
              type="button"
              aria-label="Decrease text size"
              onClick={() => setFontScale((s) => Math.max(85, s - 10))}
              className="min-h-[36px] px-3 text-xs font-bold hover:bg-elevated"
            >
              A−
            </button>
            <button
              type="button"
              aria-label="Increase text size"
              onClick={() => setFontScale((s) => Math.min(185, s + 10))}
              className="min-h-[36px] border-l border-border px-3 text-xs font-bold hover:bg-elevated"
            >
              A+
            </button>
          </div>
        </div>
      </div>

      <header className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-primary">{book.title}</h2>
        <p className="text-xs text-secondary tabular-nums">
          {book.author} · Page {page} of {book.page_count} · Progress saved automatically
        </p>
      </header>

      {readerError && (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
          {readerError}
        </p>
      )}

      {!book.has_text_layer && (
        <div role="status" className="rounded-2xl bg-warning/10 p-3 text-xs text-warning">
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
            title={book.title}
            src={`${activePdfUrl}#page=${page}${book.is_free ? '' : '&toolbar=0'}`}
            className={`h-[68vh] w-full rounded-2xl border border-border bg-surface ${iframeThemeClass}`}
          />
        )
      ) : (
        <article
          className="min-h-[300px] rounded-3xl border border-border bg-surface px-6 py-8 font-serif shadow-sm sm:px-10 sm:py-12"
          style={{ fontSize: `${fontScale}%` }}
        >
          <p className="mb-4 font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
            Page {page}
          </p>
          <p className="mx-auto max-w-[65ch] leading-[1.9] text-primary">
            {sampleText ?? 'End of the included preview excerpt. Additional pages will appear once the full edition is published.'}
          </p>
        </article>
      )}

      {/* Page scrubber */}
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => updatePage(page - 1)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border hover:bg-elevated disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <input
          type="range"
          aria-label="Scrub pages"
          min={1}
          max={Math.max(1, book.page_count)}
          value={page}
          onChange={(e) => updatePage(Number(e.target.value))}
          className="chub-scrubber flex-1"
        />
        <span className="text-xs font-semibold text-secondary tabular-nums">
          {page} / {book.page_count}
        </span>
        <button
          type="button"
          aria-label="Next page"
          disabled={page >= book.page_count}
          onClick={() => updatePage(page + 1)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border hover:bg-elevated disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Save / Share Quote */}
      {book.has_text_layer && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
            Save or Share Quote · Page {page}
          </h3>
          <textarea
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            rows={2}
            placeholder="Select text on the page above or paste a favorite quote…"
            className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSaveQuoteToNotebook()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
            >
              <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
            </button>
            <button
              type="button"
              onClick={() => handleShareQuoteToChat()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-accent/40 px-4 text-xs font-semibold text-accent hover:bg-accent/10"
            >
              <Share2 className="h-3.5 w-3.5" /> Share to Chat
            </button>
            {sampleText && (
              <button
                type="button"
                onClick={() => handleSaveQuoteToNotebook(sampleText)}
                className="min-h-[38px] rounded-full border border-border px-4 text-xs font-medium text-primary hover:bg-elevated"
              >
                Save This Page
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
              className="rounded-full border border-border bg-surface px-3 py-1 font-medium hover:border-accent"
            >
              Page {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
