import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Highlighter,
  ListTree,
  Lock,
  NotebookPen,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  isSignedUrlExpiringSoon,
  truncateExcerpt,
  type BookHighlightColor,
  type BookHighlightRecord,
  type BookSummary,
  type ThemeMode,
} from '@christian-hub/shared';
import { PdfCanvasReader } from '../../../components/PdfCanvasReader';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import {
  cacheEncryptedPaidPdfOffline,
  getCachedPaidPdfBlob,
  getCachedPdfBlob,
  removeCachedPaidPdf,
  removeCachedPdf,
  requestSignedPaidPdfUrl,
} from '../../../lib/library-store';
import { LibraryOfflineBanner } from '../components/LibraryStates';
import {
  deleteBookHighlight,
  downloadFreeBookWithProgress,
  listBookHighlights,
  loadMergedBookProgress,
  saveBookHighlight,
  saveReadingProgress,
  setBookShelfStatus,
} from '../data/library-repository';

const HIGHLIGHT_SWATCHES: ReadonlyArray<{
  id: BookHighlightColor;
  label: string;
  bg: string;
  border: string;
}> = [
  { id: 'yellow', label: 'Yellow', bg: 'bg-amber-300/25', border: 'border-amber-400' },
  { id: 'sky', label: 'Sky', bg: 'bg-sky-300/25', border: 'border-sky-400' },
  { id: 'green', label: 'Green', bg: 'bg-emerald-300/25', border: 'border-emerald-400' },
  { id: 'rose', label: 'Rose', bg: 'bg-rose-300/25', border: 'border-rose-400' },
];

/**
 * Full-featured Library Reader (SRS §4.3, §4.4, §8):
 * - Last-read page or deep-link ?page=N (LIB-RDR-01)
 * - Buttons, touch swipe, arrow keys, and scrubber (LIB-RDR-02)
 * - Side drawer / phone sheet: Contents, Thumbnails, Bookmarks (LIB-RDR-03)
 * - Light / Sepia / Dark reader theme override & zoom (LIB-RDR-04)
 * - Byte-range streaming via pdf.js (LIB-RDR-05)
 * - Search inside text-based book (LIB-RDR-06)
 * - Auto-hide reading controls restored on tap or key press (LIB-RDR-07)
 * - Scanned-book explanation (LIB-RDR-08)
 * - Colored highlights + private notes (LIB-PER-05)
 * - Quote to Notebook & Community w/ paid limit (LIB-PER-04, LIB-PER-06)
 */
export function LibraryReaderView({
  book,
  onOfflineChanged,
}: {
  book: BookSummary;
  onOfflineChanged?: () => void;
}) {
  const { authUser } = useAuth();
  const { theme: appTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [highlights, setHighlights] = useState<BookHighlightRecord[]>(() =>
    listBookHighlights(book.id)
  );
  const [fontScale, setFontScale] = useState(108);
  const [readerTheme, setReaderTheme] = useState<ThemeMode>(appTheme);
  const [controlsHidden, setControlsHidden] = useState(false);

  // Side drawer / phone sheet (Contents | Thumbnails | Bookmarks | Search)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'thumbs' | 'bookmarks' | 'search'>('toc');
  const [inBookQuery, setInBookQuery] = useState('');

  // Highlight / Quote form
  const [quoteText, setQuoteText] = useState('');
  const [highlightColor, setHighlightColor] = useState<BookHighlightColor>('yellow');
  const [highlightNote, setHighlightNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);

  // Signed URL & offline PDF state
  const [signedSession, setSignedSession] = useState<{ url: string; expires_at: string | null } | null>(null);
  const [cachedPdfUrl, setCachedPdfUrl] = useState<string | null>(null);
  const [pdfSavedOffline, setPdfSavedOffline] = useState(false);
  const [readerMode, setReaderMode] = useState<'canvas' | 'native'>('canvas');
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const touchStartX = useRef<number | null>(null);
  const lastSetPageRef = useRef<number | null>(null);
  const initialSearchParamsRef = useRef(searchParams);
  initialSearchParamsRef.current = searchParams;

  useEffect(() => {
    setReaderTheme(appTheme);
  }, [appTheme]);

  useEffect(() => {
    let active = true;
    void loadMergedBookProgress(book.id, authUser?.id).then((merged) => {
      if (!active) return;
      const paramPage = Number(initialSearchParamsRef.current.get('page') ?? 0);
      const target =
        paramPage >= 1 && paramPage <= book.page_count
          ? paramPage
          : Math.max(1, Math.min(book.page_count, merged.last_read_page));
      lastSetPageRef.current = target;
      setPage(target);
      setBookmarks(merged.bookmarks);
    });
    setHighlights(listBookHighlights(book.id));
    setQuoteText('');
    setHighlightNote('');
    setReaderError(null);
    setSignedSession(null);
    return () => {
      active = false;
    };
  }, [book.id, book.page_count, authUser?.id]);

  // Honor external ?page=N link clicks within the same book without resetting drafts on self page turns
  useEffect(() => {
    const paramPage = Number(searchParams.get('page') ?? 0);
    if (paramPage >= 1 && paramPage <= book.page_count && paramPage !== lastSetPageRef.current) {
      lastSetPageRef.current = paramPage;
      setPage(paramPage);
    }
  }, [searchParams, book.page_count]);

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
      setReaderError(res.error ?? 'Unable to open this book right now.');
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

  const updatePage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(book.page_count, nextPage));
      lastSetPageRef.current = clamped;
      setPage(clamped);
      setSearchParams({ page: String(clamped) }, { replace: true });
      void saveReadingProgress(
        {
          book_id: book.id,
          last_read_page: clamped,
          bookmarks,
          updated_at: new Date().toISOString(),
        },
        authUser?.id
      );
      if (clamped >= book.page_count && book.page_count > 1) {
        setBookShelfStatus(book.id, 'finished', authUser?.id);
      } else if (clamped > 1) {
        setBookShelfStatus(book.id, 'reading', authUser?.id);
      }
    },
    [book.id, book.page_count, bookmarks, authUser?.id, setSearchParams]
  );

  // Keyboard navigation & control restore (LIB-RDR-02, LIB-RDR-07)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (controlsHidden) setControlsHidden(false);
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        updatePage(page + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updatePage(page - 1);
      } else if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, controlsHidden, drawerOpen, updatePage]);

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
    setNotice(next.includes(page) ? `Bookmarked page ${page}` : `Removed bookmark on page ${page}`);
  };

  const handleSaveHighlight = () => {
    const selected = (quoteText || window.getSelection()?.toString() || '').trim();
    if (!selected) {
      setNotice('Select or paste a quote first to highlight it.');
      return;
    }
    saveBookHighlight(
      {
        book_id: book.id,
        page_number: page,
        quote_text: selected,
        color: highlightColor,
        note_text: highlightNote,
      },
      authUser?.id
    );
    setHighlights(listBookHighlights(book.id));
    setHighlightNote('');
    setNotice(`Saved highlight on page ${page}`);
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

  const onTouchStart = (e: TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 55) {
      if (delta < 0) updatePage(page + 1);
      else updatePage(page - 1);
    }
  };

  const searchHits = useMemo(() => {
    const q = inBookQuery.trim().toLowerCase();
    if (!q || !book.sample_pages) return [];
    return book.sample_pages
      .map((text, idx) => ({ page: idx + 1, text }))
      .filter((entry) => entry.text.toLowerCase().includes(q));
  }, [inBookQuery, book.sample_pages]);

  const pageHighlights = useMemo(
    () => highlights.filter((h) => h.page_number === page),
    [highlights, page]
  );

  const activePdfUrl = book.is_free ? (cachedPdfUrl ?? book.pdf_url) : (cachedPdfUrl ?? signedSession?.url ?? null);
  const iframeThemeClass =
    readerTheme === 'dark' ? 'invert hue-rotate-180' : readerTheme === 'sepia' ? 'sepia-[.35]' : '';
  const readerSurfaceStyle =
    readerTheme === 'sepia'
      ? 'bg-[#f4ecd8] text-[#3b2f20] border-[#d5c4a1]'
      : readerTheme === 'light'
        ? 'bg-[#faf9f6] text-[#1a1d21] border-[#e5e2dc]'
        : 'bg-[#101928] text-[#f3f4f6] border-[#243247]';

  const sampleText = book.sample_pages?.[page - 1];

  return (
    <div className="space-y-4">
      {isOffline && <LibraryOfflineBanner />}

      {/* Top Reading Toolbar — auto-hides in focus mode (LIB-RDR-07) */}
      {!controlsHidden && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Link
              to={`/library/${encodeURIComponent(book.id)}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-accent hover:border-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Details
            </Link>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('toc');
                setDrawerOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-primary hover:border-accent"
            >
              <ListTree className="h-4 w-4 text-accent" />
              <span className="hidden sm:inline">Contents</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('search');
                setDrawerOpen(true);
              }}
              aria-label="Search inside book"
              className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-border bg-surface text-primary hover:border-accent"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Reader Theme Override (LIB-RDR-04) */}
            <div role="group" aria-label="Reader theme" className="flex overflow-hidden rounded-full border border-border bg-surface text-[11px] font-semibold">
              {(['light', 'sepia', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={readerTheme === t}
                  onClick={() => setReaderTheme(t)}
                  className={`min-h-[44px] px-3 capitalize ${
                    readerTheme === t ? 'bg-accent text-accent-ink' : 'text-secondary hover:text-primary'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center overflow-hidden rounded-full border border-border bg-surface">
              <button
                type="button"
                aria-label="Decrease text size"
                onClick={() => setFontScale((s) => Math.max(85, s - 10))}
                className="min-h-[44px] px-3 text-xs font-bold hover:bg-elevated"
              >
                A−
              </button>
              <button
                type="button"
                aria-label="Increase text size"
                onClick={() => setFontScale((s) => Math.min(185, s + 10))}
                className="min-h-[44px] border-l border-border px-3 text-xs font-bold hover:bg-elevated"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              aria-pressed={bookmarks.includes(page)}
              aria-label={bookmarks.includes(page) ? 'Remove bookmark' : 'Bookmark page'}
              onClick={toggleBookmarkPage}
              className={`flex h-[44px] w-[44px] items-center justify-center rounded-full border ${
                bookmarks.includes(page)
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-border bg-surface text-primary'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${bookmarks.includes(page) ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              aria-label="Hide reading controls"
              onClick={() => setControlsHidden(true)}
              className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-border bg-surface text-secondary hover:text-primary"
            >
              <EyeOff className="h-4 w-4" />
            </button>

            {book.is_free && book.pdf_url && (
              <button
                type="button"
                onClick={async () => {
                  if (pdfSavedOffline) {
                    await removeCachedPdf(book.id);
                    setCachedPdfUrl(null);
                    setPdfSavedOffline(false);
                  } else {
                    const res = await downloadFreeBookWithProgress(book);
                    if (res.ok) {
                      const blob = await getCachedPdfBlob(book.id);
                      if (blob) {
                        setCachedPdfUrl(URL.createObjectURL(blob));
                        setPdfSavedOffline(true);
                      }
                    } else {
                      setReaderError(res.error ?? 'Download failed.');
                    }
                  }
                  onOfflineChanged?.();
                }}
                aria-label={pdfSavedOffline ? 'Remove offline copy' : 'Save offline'}
                className={`flex h-[44px] w-[44px] items-center justify-center rounded-full border ${
                  pdfSavedOffline ? 'border-answered/50 text-answered' : 'border-border bg-surface text-primary'
                }`}
              >
                <Download className="h-4 w-4" />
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
                      setReaderError(res.error ?? 'Offline save failed.');
                    }
                  }
                  onOfflineChanged?.();
                }}
                aria-label={pdfSavedOffline ? 'Remove encrypted offline copy' : 'Save encrypted offline'}
                className={`flex h-[44px] w-[44px] items-center justify-center rounded-full border ${
                  pdfSavedOffline ? 'border-answered/50 text-answered' : 'border-border bg-surface text-primary'
                }`}
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            {!book.is_free && (
              <button
                type="button"
                onClick={() => void refreshSignedUrl()}
                aria-label="Refresh reading link"
                className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-border bg-surface text-primary"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}

            {activePdfUrl && (
              <button
                type="button"
                onClick={() => setReaderMode((m) => (m === 'canvas' ? 'native' : 'canvas'))}
                className="min-h-[44px] rounded-full border border-border bg-surface px-3.5 text-xs font-medium"
              >
                {readerMode === 'canvas' ? 'Native' : 'Canvas'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Restore controls button when hidden */}
      {controlsHidden && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setControlsHidden(false)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface/90 px-4 text-xs font-semibold text-primary shadow backdrop-blur"
          >
            <Eye className="h-3.5 w-3.5 text-accent" /> Show controls
          </button>
        </div>
      )}

      {!controlsHidden && (
        <header className="space-y-0.5">
          <h2 className="text-xl font-bold tracking-tight text-primary sm:text-2xl">{book.title}</h2>
          <p className="text-xs text-secondary tabular-nums">
            {book.author} · Page {page} of {book.page_count}
          </p>
        </header>
      )}

      {readerError && (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
          {readerError}
        </p>
      )}

      {notice && (
        <p role="status" className="rounded-2xl bg-accent/10 px-4 py-2 text-xs font-medium text-accent">
          {notice}
        </p>
      )}

      {!book.has_text_layer && (
        <div role="status" className="rounded-2xl bg-warning/10 p-3 text-xs text-warning">
          Text selection isn&apos;t available for this book because it contains scanned images.
        </div>
      )}

      {/* Main Reading Area (touch-swipe & tap-to-restore controls) */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onClick={() => {
          if (controlsHidden) setControlsHidden(false);
        }}
      >
        {activePdfUrl ? (
          readerMode === 'canvas' ? (
            <PdfCanvasReader
              url={activePdfUrl}
              page={page}
              scalePercent={fontScale}
              theme={readerTheme}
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
            onMouseUp={() => {
              const sel = window.getSelection()?.toString()?.trim();
              if (sel) setQuoteText(sel);
            }}
            className={`min-h-[340px] rounded-3xl border px-6 py-9 font-serif shadow-sm transition-colors sm:px-12 sm:py-14 ${readerSurfaceStyle}`}
            style={{ fontSize: `${fontScale}%` }}
          >
            <p className="mb-5 font-sans text-[11px] font-semibold uppercase tracking-[0.16em] opacity-60">
              Page {page}
            </p>
            <p className="mx-auto max-w-[65ch] leading-[1.9]">
              {sampleText ??
                'End of the included reading excerpt. Additional pages appear when the full edition is published.'}
            </p>
          </article>
        )}
      </div>

      {/* Page scrubber & buttons */}
      {!controlsHidden && (
        <>
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
            <button
              type="button"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => updatePage(page - 1)}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-border hover:bg-elevated disabled:opacity-35"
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
              className="flex h-11 w-11 items-center justify-center rounded-full border border-border hover:bg-elevated disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Highlights, Private Notes & Quote Sharing (LIB-PER-04..06) */}
          {book.has_text_layer && (
            <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-secondary">
                  <Highlighter className="h-3.5 w-3.5 text-accent" /> Highlight, Note, or Share Quote · Page {page}
                </h3>
                <div role="group" aria-label="Highlight color" className="flex items-center gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      aria-label={`${sw.label} highlight`}
                      aria-pressed={highlightColor === sw.id}
                      onClick={() => setHighlightColor(sw.id)}
                      className={`h-7 w-7 rounded-full border-2 ${sw.bg} ${
                        highlightColor === sw.id ? `${sw.border} ring-2 ring-accent` : 'border-border'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <textarea
                value={quoteText}
                onChange={(e) => setQuoteText(e.target.value)}
                rows={2}
                placeholder="Select text above or paste a quote from this page…"
                className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-primary"
              />
              <input
                type="text"
                value={highlightNote}
                onChange={(e) => setHighlightNote(e.target.value)}
                placeholder="Private note on this highlight (optional)…"
                className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-primary"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveHighlight}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-elevated px-4 text-xs font-semibold text-primary hover:border hover:border-accent"
                >
                  <Highlighter className="h-3.5 w-3.5 text-accent" /> Save Highlight
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveQuoteToNotebook()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
                >
                  <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
                </button>
                <button
                  type="button"
                  onClick={() => handleShareQuoteToChat()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-accent/40 px-4 text-xs font-semibold text-accent hover:bg-accent/10"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share to Chat
                </button>
                {sampleText && (
                  <button
                    type="button"
                    onClick={() => setQuoteText(sampleText)}
                    className="min-h-[44px] rounded-full border border-border px-4 text-xs font-medium text-primary hover:bg-elevated"
                  >
                    Use This Page
                  </button>
                )}
              </div>

              {pageHighlights.length > 0 && (
                <div className="space-y-2 border-t border-border pt-3">
                  <p className="text-[11px] font-semibold text-secondary">
                    Your Highlights on Page {page} (Private)
                  </p>
                  {pageHighlights.map((hl) => {
                    const swatch = HIGHLIGHT_SWATCHES.find((s) => s.id === hl.color) ?? HIGHLIGHT_SWATCHES[0]!;
                    return (
                      <div
                        key={hl.id}
                        className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs ${swatch.bg} ${swatch.border}/50`}
                      >
                        <div className="space-y-1">
                          <p className="font-serif italic text-primary">“{hl.quote_text}”</p>
                          {hl.note_text && <p className="text-secondary">{hl.note_text}</p>}
                        </div>
                        <button
                          type="button"
                          aria-label="Delete highlight"
                          onClick={() => {
                            deleteBookHighlight(hl.id, authUser?.id);
                            setHighlights(listBookHighlights(book.id));
                          }}
                          className="p-1 text-secondary hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Side Drawer (Desktop) / Sheet (Phone): Contents, Thumbnails, Bookmarks, In-Book Search (LIB-RDR-03, 06) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[70] flex justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Reader navigation"
            className="flex h-full w-full max-w-sm flex-col border-l border-border bg-canvas text-primary shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 className="text-sm font-bold">Reader Menu</h3>
              <button
                type="button"
                aria-label="Close reader menu"
                onClick={() => setDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 border-b border-border p-2 text-[11px] font-semibold">
              {(
                [
                  ['toc', 'Contents'],
                  ['thumbs', 'Pages'],
                  ['bookmarks', `Marks (${bookmarks.length})`],
                  ['search', 'Search'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={drawerTab === id}
                  onClick={() => setDrawerTab(id)}
                  className={`min-h-[38px] rounded-xl ${
                    drawerTab === id ? 'bg-accent text-accent-ink' : 'text-secondary hover:bg-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 text-xs">
              {drawerTab === 'toc' && (
                book.toc && book.toc.length > 0 ? (
                  <div className="space-y-1.5">
                    {book.toc.map((entry) => (
                      <button
                        key={`${entry.title}-${entry.page}`}
                        type="button"
                        onClick={() => {
                          updatePage(entry.page);
                          setDrawerOpen(false);
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-left ${
                          page === entry.page
                            ? 'bg-accent/15 font-semibold text-accent'
                            : 'hover:bg-surface'
                        }`}
                      >
                        <span className="truncate">{entry.title}</span>
                        <span className="tabular-nums text-secondary">p.{entry.page}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-secondary">No table of contents recorded for this edition.</p>
                )
              )}

              {drawerTab === 'thumbs' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {Array.from({ length: Math.min(24, book.page_count) }, (_, i) => i + 1).map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        updatePage(num);
                        setDrawerOpen(false);
                      }}
                      className={`flex aspect-[3/4] flex-col justify-between rounded-xl border p-2.5 text-left ${
                        num === page
                          ? 'border-accent bg-accent/15 text-primary'
                          : 'border-border bg-surface text-secondary hover:border-accent'
                      }`}
                    >
                      <p className="line-clamp-4 font-serif text-[10px] leading-snug">
                        {book.sample_pages?.[num - 1] ?? `Page ${num}`}
                      </p>
                      <span className="text-[10px] font-bold tabular-nums text-accent">
                        p.{num}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {drawerTab === 'bookmarks' && (
                bookmarks.length === 0 ? (
                  <p className="text-secondary">No bookmarked pages yet. Tap the bookmark button while reading.</p>
                ) : (
                  <div className="space-y-1.5">
                    {bookmarks.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          updatePage(p);
                          setDrawerOpen(false);
                        }}
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-border bg-surface px-3 hover:border-accent"
                      >
                        <span className="font-semibold">Page {p}</span>
                        <span className="truncate pl-2 text-secondary">
                          {book.sample_pages?.[p - 1]?.slice(0, 32) ?? ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              )}

              {drawerTab === 'search' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={inBookQuery}
                    onChange={(e) => setInBookQuery(e.target.value)}
                    placeholder="Find word or phrase in book…"
                    className="min-h-[44px] w-full rounded-full border border-border bg-surface px-4 text-xs text-primary"
                  />
                  {inBookQuery.trim() && (
                    searchHits.length === 0 ? (
                      <p className="text-secondary">No matches in this text.</p>
                    ) : (
                      <div className="space-y-2">
                        {searchHits.map((hit) => (
                          <button
                            key={hit.page}
                            type="button"
                            onClick={() => {
                              updatePage(hit.page);
                              setDrawerOpen(false);
                            }}
                            className="w-full rounded-xl border border-border bg-surface p-3 text-left hover:border-accent"
                          >
                            <p className="font-bold text-accent">Page {hit.page}</p>
                            <p className="mt-1 line-clamp-2 font-serif text-primary">{hit.text}</p>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
