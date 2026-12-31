import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, ListTree, Search } from 'lucide-react';
import type { ThemeMode } from '@christian-hub/shared';

/**
 * Minimal Reading Room reader chrome matching SRS §14.3 & §15.2:
 * Top bar:  <   Title   Aa (font size & Light/Sepia/Dark popover)
 * Bottom:   [---o------]   Contents   Mark
 */
export function ReaderTopControls({
  bookId,
  title,
  fontScale,
  readerTheme,
  onFontScaleChange,
  onThemeChange,
  onOpenSearch,
}: {
  bookId: string;
  title: string;
  fontScale: number;
  readerTheme: ThemeMode;
  onFontScaleChange: (next: number) => void;
  onThemeChange: (next: ThemeMode) => void;
  onOpenSearch: () => void;
}) {
  const [aaOpen, setAaOpen] = useState(false);

  return (
    <div className="relative flex items-center justify-between gap-2 border-b border-border/70 pb-3">
      <Link
        to={`/library/${encodeURIComponent(bookId)}`}
        aria-label="Back to book details"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-elevated"
      >
        <ArrowLeft className="h-5 w-5" />
      </Link>

      <h2 className="min-w-0 flex-1 truncate text-center font-serif text-base font-bold text-primary">
        {title}
      </h2>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label="Search inside book"
          onClick={onOpenSearch}
          className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-elevated"
        >
          <Search className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-expanded={aaOpen}
          aria-label="Text size and theme"
          onClick={() => setAaOpen((v) => !v)}
          className={`flex h-11 min-w-[44px] items-center justify-center rounded-full px-3 font-serif text-sm font-bold rr-motion ${
            aaOpen ? 'bg-accent text-accent-ink' : 'text-primary hover:bg-elevated'
          }`}
        >
          Aa
        </button>
      </div>

      {aaOpen && (
        <div
          role="dialog"
          aria-label="Display settings"
          className="absolute right-0 top-14 z-30 w-64 space-y-4 rounded-2xl border border-border bg-surface p-4 text-xs shadow-xl"
        >
          <div className="space-y-2">
            <span className="font-semibold text-secondary">Paper tone</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['light', 'sepia', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={readerTheme === mode}
                  onClick={() => onThemeChange(mode)}
                  className={`min-h-[40px] rounded-xl border font-semibold capitalize rr-motion ${
                    readerTheme === mode
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-border bg-canvas text-primary'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-secondary">Text size</span>
              <span className="tabular-nums text-primary">{fontScale}%</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-label="Decrease text size"
                onClick={() => onFontScaleChange(Math.max(85, fontScale - 10))}
                className="min-h-[42px] rounded-xl border border-border bg-canvas font-serif text-sm font-bold text-primary hover:border-accent"
              >
                A−
              </button>
              <button
                type="button"
                aria-label="Increase text size"
                onClick={() => onFontScaleChange(Math.min(185, fontScale + 10))}
                className="min-h-[42px] rounded-xl border border-border bg-canvas font-serif text-base font-bold text-primary hover:border-accent"
              >
                A+
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ReaderBottomControls({
  page,
  totalPages,
  isBookmarked,
  onPageChange,
  onOpenContents,
  onToggleBookmark,
}: {
  page: number;
  totalPages: number;
  isBookmarked: boolean;
  onPageChange: (next: number) => void;
  onOpenContents: () => void;
  onToggleBookmark: () => void;
}) {
  return (
    <div className="space-y-3 border-t border-border/70 pt-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-primary hover:border-accent disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <input
          type="range"
          aria-label="Jump to page"
          min={1}
          max={Math.max(1, totalPages)}
          value={page}
          onChange={(e) => onPageChange(Number(e.target.value))}
          className="chub-scrubber flex-1"
        />

        <span className="shrink-0 text-xs font-medium text-secondary tabular-nums">
          {page} / {totalPages}
        </span>

        <button
          type="button"
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-primary hover:border-accent disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenContents}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:border-accent"
        >
          <ListTree className="h-4 w-4 text-accent" /> Contents
        </button>

        <button
          type="button"
          aria-pressed={isBookmarked}
          onClick={onToggleBookmark}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-xs font-semibold rr-motion ${
            isBookmarked
              ? 'border-accent bg-accent/15 text-accent'
              : 'border-border bg-surface text-primary hover:border-accent'
          }`}
        >
          <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
          {isBookmarked ? 'Marked' : 'Mark'}
        </button>
      </div>
    </div>
  );
}
