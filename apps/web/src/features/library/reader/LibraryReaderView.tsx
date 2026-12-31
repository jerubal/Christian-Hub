import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Highlighter,
  NotebookPen,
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
  getCachedPaidPdfBlob,
  getCachedPdfBlob,
  requestSignedPaidPdfUrl,
} from '../../../lib/library-store';
import { LibraryOfflineBanner } from '../components/LibraryStates';
import { ReaderBottomControls, ReaderTopControls } from '../components/ReaderControls';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import {
  deleteBookHighlight,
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
 * Quiet Reading Room Reader (`/library/:bookId/read`) — SRS §4.3, §4.4, §14.3:
 * - Controls hidden: serene page text + quiet page number at bottom-right.
 * - Controls shown: < Title Aa on top, scrubber + Contents + Mark on bottom.
 * - Selecting text offers Highlight, Note, Save to Notebook, and Share.
 */
export function LibraryReaderView({
  book,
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
  const [fontScale, setFontScale] = useState(110);
  const [readerTheme, setReaderTheme] = useState<ThemeMode>(appTheme);
  const [controlsHidden, setControlsHidden] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'thumbs' | 'bookmarks' | 'search'>('toc');
  const [inBookQuery, setInBookQuery] = useState('');

  const [quoteText, setQuoteText] = useState('');
  const [highlightColor, setHighlightColor] = useState<BookHighlightColor>('yellow');
  const [highlightNote, setHighlightNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);

  const [signedSession, setSignedSession] = useState<{ url: string; expires_at: string | null } | null>(null);
  const [cachedPdfUrl, setCachedPdfUrl] = useState<string | null>(null);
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
        return;
      }
      objUrl = URL.createObjectURL(blob);
      setCachedPdfUrl(objUrl);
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

  // Arrow keys navigate & any key restores hidden controls (§13.1, §14.3)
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
    setNotice(next.includes(page) ? `Marked page ${page}` : `Removed mark on page ${page}`);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const handleSaveHighlight = () => {
    const selected = (quoteText || window.getSelection()?.toString() || '').trim();
    if (!selected) return;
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
    setNoteOpen(false);
    setNotice(`Highlighted on page ${page}`);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const handleSaveQuoteToNotebook = () => {
    const selected = quoteText || window.getSelection()?.toString() || '';
    const excerpt = truncateExcerpt(selected, MAX_PRIVATE_NOTE_QUOTE_CHARS).text;
    const params = new URLSearchParams({ ref: 'book', id: book.id, page: String(page) });
    if (excerpt) params.set('excerpt', excerpt);
    navigate(`/notebook?${params.toString()}`);
  };

  const handleShareQuoteToChat = () => {
    const selected = quoteText || window.getSelection()?.toString() || '';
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

  const activePdfUrl = book.is_free
    ? (cachedPdfUrl ?? book.pdf_url)
    : (cachedPdfUrl ?? signedSession?.url ?? null);

  const paperTone =
    readerTheme === 'sepia'
      ? 'bg-[#f4ecd8] text-[#3b2f20]'
      : readerTheme === 'light'
        ? 'bg-[#faf7f0] text-[#1f2430]'
        : 'bg-[#151412] text-[#ece7dd]';

  const iframeThemeClass =
    readerTheme === 'dark' ? 'invert hue-rotate-180' : readerTheme === 'sepia' ? 'sepia-[.35]' : '';
  const sampleText = book.sample_pages?.[page - 1];

  return (
    <ReadingRoomShell>
      <div className="mx-auto max-w-3xl space-y-5">
        {isOffline && <LibraryOfflineBanner />}

        {!controlsHidden && (
          <ReaderTopControls
            bookId={book.id}
            title={book.title}
            fontScale={fontScale}
            readerTheme={readerTheme}
            onFontScaleChange={setFontScale}
            onThemeChange={setReaderTheme}
            onOpenSearch={() => {
              setDrawerTab('search');
              setDrawerOpen(true);
            }}
          />
        )}

        {readerError && (
          <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
            {readerError}
          </p>
        )}

        {notice && (
          <p role="status" className="text-center text-xs font-medium text-accent">
            {notice}
          </p>
        )}

        {!book.has_text_layer && (
          <div role="status" className="rounded-2xl bg-warning/10 p-3 text-xs text-warning">
            Text selection isn&apos;t available for this book because it contains scanned images.
          </div>
        )}

        {/* Serene Quiet Page Area (§14.3): tap blank area to toggle quiet mode */}
        <div
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onClick={() => {
            if (!window.getSelection()?.toString().trim()) {
              setControlsHidden((v) => !v);
            }
          }}
          className="cursor-pointer select-text"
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
              onMouseUp={(e) => {
                const sel = window.getSelection()?.toString()?.trim();
                if (sel) {
                  e.stopPropagation();
                  setQuoteText(sel);
                  setControlsHidden(false);
                }
              }}
              className={`relative min-h-[42vh] rounded-2xl px-6 py-9 font-serif rr-motion sm:px-14 sm:py-12 ${paperTone}`}
              style={{ fontSize: `${fontScale}%` }}
            >
              <p className="mx-auto max-w-[60ch] leading-[1.95]">
                {sampleText ??
                  'End of the included reading excerpt. Additional pages appear when the full edition is published.'}
              </p>

              {/* Quiet corner page number when controls are hidden (§14.3) */}
              {controlsHidden && (
                <span className="absolute bottom-4 right-6 font-sans text-xs tabular-nums opacity-55">
                  {page}
                </span>
              )}
            </article>
          )}
        </div>

        {/* Selecting text (or tapping to quote) offers Highlight, Note, Save to Notebook & Share (§14.3) */}
        {!controlsHidden && book.has_text_layer && (quoteText.trim().length > 0 || pageHighlights.length > 0) && (
          <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
            {quoteText.trim().length > 0 && (
              <>
                <p className="line-clamp-2 font-serif text-xs italic text-secondary">
                  “{quoteText.trim()}”
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="Highlight color" className="flex items-center gap-1.5 pr-1">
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

                  <button
                    type="button"
                    onClick={handleSaveHighlight}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-elevated px-3.5 text-xs font-semibold text-primary hover:border hover:border-accent"
                  >
                    <Highlighter className="h-3.5 w-3.5 text-accent" /> Highlight
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteOpen((v) => !v)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border px-3.5 text-xs font-semibold text-primary hover:border-accent"
                  >
                    Note
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveQuoteToNotebook}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
                  >
                    <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
                  </button>
                  <button
                    type="button"
                    onClick={handleShareQuoteToChat}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-accent/40 px-3.5 text-xs font-semibold text-accent"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                  <button
                    type="button"
                    aria-label="Clear selection"
                    onClick={() => setQuoteText('')}
                    className="ml-auto p-1 text-secondary hover:text-primary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {noteOpen && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={highlightNote}
                      onChange={(e) => setHighlightNote(e.target.value)}
                      placeholder="Write a private note on this passage…"
                      className="min-h-[40px] flex-1 rounded-xl border border-border bg-canvas px-3 text-xs text-primary"
                    />
                    <button
                      type="button"
                      onClick={handleSaveHighlight}
                      className="min-h-[40px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
                    >
                      Save
                    </button>
                  </div>
                )}
              </>
            )}

            {pageHighlights.length > 0 && (
              <div className="space-y-2 pt-1">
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

        {/* Quiet inline fallback button so keyboard/mouse users can also quote whole page */}
        {!controlsHidden && book.has_text_layer && sampleText && !quoteText.trim() && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setQuoteText(sampleText)}
              className="text-xs font-medium text-secondary hover:text-accent hover:underline"
            >
              Highlight or save this passage
            </button>
          </div>
        )}

        {!controlsHidden && (
          <ReaderBottomControls
            page={page}
            totalPages={book.page_count}
            isBookmarked={bookmarks.includes(page)}
            onPageChange={updatePage}
            onOpenContents={() => {
              setDrawerTab('toc');
              setDrawerOpen(true);
            }}
            onToggleBookmark={toggleBookmarkPage}
          />
        )}
      </div>

      {/* Side Drawer (desktop) / Sheet (phone): Contents, Pages, Marks, Search */}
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
            aria-label="Reader menu"
            className="flex h-full w-full max-w-sm flex-col border-l border-border bg-surface text-primary shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 className="font-serif text-sm font-bold">Contents</h3>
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
                  ['toc', 'Chapters'],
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
                  className={`min-h-[38px] rounded-xl rr-motion ${
                    drawerTab === id ? 'bg-accent text-accent-ink' : 'text-secondary hover:bg-elevated'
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
                            : 'hover:bg-elevated'
                        }`}
                      >
                        <span className="truncate font-serif">{entry.title}</span>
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
                          : 'border-border bg-canvas text-secondary hover:border-accent'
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
                  <p className="text-secondary">No bookmarked pages yet.</p>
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
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-border bg-canvas px-3 hover:border-accent"
                      >
                        <span className="font-semibold">Page {p}</span>
                        <span className="truncate pl-2 font-serif text-secondary">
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
                    className="min-h-[44px] w-full rounded-full border border-border bg-canvas px-4 text-xs text-primary"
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
                            className="w-full rounded-xl border border-border bg-canvas p-3 text-left hover:border-accent"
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
    </ReadingRoomShell>
  );
}
