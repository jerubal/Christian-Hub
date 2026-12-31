import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Heart, ShoppingBag, Star } from 'lucide-react';
import { computeReadingPercent, formatPrice, type BookSummary } from '@christian-hub/shared';
import { BookCover } from './BookCover';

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
 * Portrait 2:3 book card (LIB-DIS-03, LIB-STO-06: never shows a Buy CTA when store is disabled).
 */
export function BookCard({
  book,
  owned,
  saved,
  offline,
  inBag,
  storeEnabled,
  lastReadPage,
  onToggleSave,
  onPrimaryAction,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const pct =
    accessible && lastReadPage > 1 ? computeReadingPercent(lastReadPage, book.page_count) : 0;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-colors hover:border-accent/60">
      <div className="relative p-3 pb-0">
        <Link to={`/library/${encodeURIComponent(book.id)}`} className="block">
          <BookCover
            title={book.title}
            author={book.author}
            publishYear={book.publish_year}
            coverUrl={book.cover_url}
            theme={book.cover_theme}
          />
        </Link>

        {/* Solid opaque badge anchored bottom-left so it never overlaps the cover icon or blurs over photos */}
        <span
          className={`pointer-events-none absolute bottom-2.5 left-5 rounded-full border border-border bg-canvas px-2.5 py-0.5 text-[10px] font-bold shadow-md ${
            accessible ? 'text-answered' : book.source_kind === 'openlibrary' ? 'text-accent' : 'text-warning'
          }`}
        >
          {book.is_free
            ? book.source_kind === 'openlibrary'
              ? 'Public Domain'
              : 'Free'
            : owned
              ? 'Owned'
              : book.source_kind === 'openlibrary'
                ? 'Open Library'
                : storeEnabled
                  ? formatPrice(book.price_cents, book.currency)
                  : 'Preview'}
        </span>

        {/* 44x44 touch target shelf bookmark/heart button with solid opaque backdrop */}
        <button
          type="button"
          aria-label={saved ? `Remove ${book.title} from Want to read` : `Add ${book.title} to Want to read`}
          aria-pressed={saved}
          onClick={onToggleSave}
          className={`absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-canvas shadow-md transition-colors hover:border-accent ${
            saved ? 'text-accent' : 'text-secondary hover:text-primary'
          }`}
        >
          <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-center justify-between gap-1 text-[10px] text-secondary">
          <span className="truncate font-semibold uppercase tracking-wide text-accent/90">
            {book.category}
          </span>
          {offline && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-answered">
              <CheckCircle2 className="h-3 w-3" /> Offline
            </span>
          )}
        </div>

        <Link
          to={`/library/${encodeURIComponent(book.id)}`}
          className="line-clamp-2 text-sm font-bold leading-snug text-primary hover:underline"
        >
          {book.title}
        </Link>
        <p className="truncate text-xs text-secondary">
          {book.author}
          {book.publish_year ? ` · ${book.publish_year}` : ''}
        </p>

        {/* Rich Open Library / Catalog metadata strip (pages, editions, rating, language) */}
        {(Boolean(book.rating_average && book.rating_average > 0) ||
          Boolean(book.edition_count && book.edition_count > 0) ||
          book.page_count > 0) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-secondary tabular-nums">
            {book.rating_average && book.rating_average > 0 ? (
              <span className="inline-flex items-center gap-0.5 font-semibold text-warning">
                <Star className="h-2.5 w-2.5 fill-current" />
                {book.rating_average.toFixed(1)}
                {book.rating_count && book.rating_count > 0 ? ` (${book.rating_count})` : ''}
              </span>
            ) : null}
            {book.page_count > 0 ? <span>{book.page_count}p</span> : null}
            {book.edition_count && book.edition_count > 0 ? <span>{book.edition_count} ed.</span> : null}
            {book.language ? <span>{book.language.toUpperCase()}</span> : null}
          </div>
        )}

        {pct > 0 && (
          <div className="space-y-1 pt-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[10px] text-secondary tabular-nums">
              Page {lastReadPage} of {book.page_count} ({pct}%)
            </p>
          </div>
        )}

        <div className="mt-auto pt-2">
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-opacity hover:opacity-95 ${
              accessible
                ? 'bg-accent text-accent-ink'
                : storeEnabled && inBag
                  ? 'border border-accent bg-accent/15 text-accent'
                  : 'bg-elevated text-primary hover:border hover:border-accent'
            }`}
          >
            {accessible && book.source_kind !== 'openlibrary' ? (
              lastReadPage > 1 ? `Resume p.${lastReadPage}` : 'Read'
            ) : book.source_kind === 'openlibrary' ? (
              'View details'
            ) : !storeEnabled ? (
              'Preview'
            ) : inBag ? (
              <>
                <Check className="h-3.5 w-3.5" /> In Bag
              </>
            ) : (
              <>
                <ShoppingBag className="h-3.5 w-3.5" /> Buy
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Horizontal list row variant for Continue Reading and Shelves (monogram cover, 44px targets).
 */
export function BookListRow({
  book,
  owned,
  saved,
  offline,
  inBag,
  storeEnabled,
  lastReadPage,
  onToggleSave,
  onPrimaryAction,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const pct =
    accessible && lastReadPage > 1 ? computeReadingPercent(lastReadPage, book.page_count) : 0;

  return (
    <article className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 transition-colors hover:border-accent/60">
      <Link to={`/library/${encodeURIComponent(book.id)}`} className="w-14 shrink-0">
        <BookCover
          title={book.title}
          author={book.author}
          coverUrl={book.cover_url}
          theme={book.cover_theme}
          size="sm"
        />
      </Link>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            className={`font-bold ${
              accessible
                ? 'text-answered'
                : book.source_kind === 'openlibrary'
                  ? 'text-accent'
                  : 'text-warning'
            }`}
          >
            {book.is_free
              ? book.source_kind === 'openlibrary'
                ? 'Public Domain'
                : 'Free'
              : owned
                ? 'Owned'
                : book.source_kind === 'openlibrary'
                  ? 'Open Library'
                  : storeEnabled
                    ? formatPrice(book.price_cents, book.currency)
                    : 'Preview'}
          </span>
          <span className="text-secondary">· {book.category}</span>
          {offline && (
            <span className="inline-flex items-center gap-0.5 text-answered">
              <CheckCircle2 className="h-3 w-3" /> Offline
            </span>
          )}
        </div>

        <Link
          to={`/library/${encodeURIComponent(book.id)}`}
          className="block truncate text-sm font-bold text-primary hover:underline"
        >
          {book.title}
        </Link>
        <p className="truncate text-xs text-secondary">
          {book.author}
          {book.publish_year ? ` · ${book.publish_year}` : ''}
          {book.page_count > 0 ? ` · ${book.page_count}p` : ''}
          {book.edition_count ? ` · ${book.edition_count} ed.` : ''}
        </p>

        {pct > 0 && (
          <div className="flex items-center gap-2 pt-1">
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-elevated">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[10px] text-secondary tabular-nums">{pct}%</span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={saved ? `Remove ${book.title} from Want to read` : `Add ${book.title} to Want to read`}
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
          className={`min-h-[44px] rounded-full px-4 text-xs font-semibold ${
            accessible
              ? 'bg-accent text-accent-ink'
              : storeEnabled && inBag
                ? 'border border-accent bg-accent/15 text-accent'
                : 'bg-elevated text-primary'
          }`}
        >
          {accessible && book.source_kind !== 'openlibrary'
            ? lastReadPage > 1
              ? 'Resume'
              : 'Read'
            : book.source_kind === 'openlibrary'
              ? 'Details'
              : !storeEnabled
                ? 'Preview'
                : inBag
                  ? 'In Bag'
                  : 'Buy'}
        </button>
      </div>
    </article>
  );
}
