import { Link } from 'react-router-dom';
import { CheckCircle2, Heart } from 'lucide-react';
import {
  computeReadingPercent,
  formatPrice,
  type BookSummary,
} from '@christian-hub/shared';
import { BookCover } from './BookCover';
import { ProgressBar } from './ProgressBar';

export interface BookItemProps {
  book: BookSummary;
  owned: boolean;
  saved: boolean;
  offline: boolean;
  inBag: boolean;
  storeEnabled: boolean;
  lastReadPage: number;
  onToggleSave: () => void;
  onPrimaryAction: () => void;
}

/**
 * Reading Room BookCard (§13.1 & §15.2):
 * Plain quiet surfaces let the 2:3 book cover carry the color;
 * displays cover, serif title, author, and calm access state without clutter.
 */
export function BookCard({
  book,
  owned,
  saved,
  offline,
  storeEnabled,
  lastReadPage,
  onToggleSave,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const isOl = book.source_kind === 'openlibrary';
  const accessLabel = book.is_free
    ? isOl
      ? 'Open Library · Free'
      : 'Free'
    : owned
      ? 'Owned'
      : isOl
        ? 'Open Library'
        : storeEnabled
          ? formatPrice(book.price_cents, book.currency)
          : 'Preview';

  const pct =
    !isOl && accessible && lastReadPage > 1
      ? computeReadingPercent(lastReadPage, book.page_count)
      : 0;

  return (
    <article className="group flex h-full flex-col gap-2">
      <Link
        to={`/library/${encodeURIComponent(book.id)}`}
        className="block rounded-xl rr-motion focus-visible:ring-2 focus-visible:ring-accent group-hover:-translate-y-0.5"
      >
        <BookCover
          title={book.title}
          author={book.author}
          publishYear={book.publish_year}
          coverUrl={book.cover_url}
          theme={book.cover_theme}
        />
      </Link>

      <div className="flex flex-1 flex-col gap-1 px-0.5">
        <Link
          to={`/library/${encodeURIComponent(book.id)}`}
          className="line-clamp-2 font-serif text-sm font-bold leading-snug text-primary hover:underline"
        >
          {book.title}
        </Link>
        <p className="truncate text-xs text-secondary">{book.author}</p>

        {pct > 0 && (
          <ProgressBar
            currentPage={lastReadPage}
            totalPages={book.page_count}
            showLabel={false}
            className="pt-1"
          />
        )}

        <div className="mt-auto flex items-center justify-between gap-1 pt-1 text-[11px] text-secondary">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span
              className={
                accessible && !isOl
                  ? 'font-semibold text-answered'
                  : isOl
                    ? 'font-medium text-secondary'
                    : 'font-semibold text-accent'
              }
            >
              {accessLabel}
            </span>
            {offline && (
              <span className="inline-flex items-center gap-0.5 text-answered">
                <CheckCircle2 className="h-3 w-3" /> Offline
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label={saved ? `Remove ${book.title} from Want to read` : `Save ${book.title} to Want to read`}
            aria-pressed={saved}
            onClick={onToggleSave}
            className={`-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full rr-motion hover:bg-elevated ${
              saved ? 'text-accent' : 'text-secondary hover:text-primary'
            }`}
          >
            <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Calm horizontal list row for Shelves & Downloads.
 */
export function BookListRow({
  book,
  owned,
  saved,
  offline,
  storeEnabled,
  lastReadPage,
  onToggleSave,
  onPrimaryAction,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const isOl = book.source_kind === 'openlibrary';
  const accessLabel = book.is_free
    ? isOl
      ? 'Open Library · Free'
      : 'Free'
    : owned
      ? 'Owned'
      : isOl
        ? 'Open Library'
        : storeEnabled
          ? formatPrice(book.price_cents, book.currency)
          : 'Preview';

  const pct =
    !isOl && accessible && lastReadPage > 1
      ? computeReadingPercent(lastReadPage, book.page_count)
      : 0;

  return (
    <article className="flex items-center gap-3.5 rounded-2xl border border-border bg-surface p-3.5 rr-motion hover:border-accent/60">
      <Link to={`/library/${encodeURIComponent(book.id)}`} className="w-12 shrink-0">
        <BookCover
          title={book.title}
          author={book.author}
          coverUrl={book.cover_url}
          theme={book.cover_theme}
          size="sm"
        />
      </Link>

      <div className="min-w-0 flex-1 space-y-0.5">
        <Link
          to={`/library/${encodeURIComponent(book.id)}`}
          className="block truncate font-serif text-sm font-bold text-primary hover:underline"
        >
          {book.title}
        </Link>
        <p className="truncate text-xs text-secondary">
          {book.author}
          {book.page_count > 0 ? ` · ${book.page_count} pages` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-secondary">
          <span className={accessible && !isOl ? 'font-medium text-answered' : ''}>
            {accessLabel}
          </span>
          {offline && (
            <span className="inline-flex items-center gap-0.5 text-answered">
              <CheckCircle2 className="h-3 w-3" /> Offline
            </span>
          )}
        </div>
        {pct > 0 && (
          <ProgressBar
            currentPage={lastReadPage}
            totalPages={book.page_count}
            showLabel={false}
            className="max-w-[180px] pt-1"
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={saved ? `Remove ${book.title} from Want to read` : `Save ${book.title} to Want to read`}
          aria-pressed={saved}
          onClick={onToggleSave}
          className={`flex h-11 w-11 items-center justify-center rounded-full hover:bg-elevated ${
            saved ? 'text-accent' : 'text-secondary hover:text-primary'
          }`}
        >
          <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onPrimaryAction}
          className="min-h-[44px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink rr-motion hover:opacity-90"
        >
          {isOl ? 'Open' : accessible ? (lastReadPage > 1 ? 'Resume' : 'Read') : 'Preview'}
        </button>
      </div>
    </article>
  );
}
