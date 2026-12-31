import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Heart, ShoppingBag } from 'lucide-react';
import { computeReadingPercent, formatPrice, type BookSummary } from '@christian-hub/shared';
import { BookCover } from './BookCover';

export interface BookItemProps {
  book: BookSummary;
  owned: boolean;
  saved: boolean;
  offline: boolean;
  inBag: boolean;
  lastReadPage: number;
  onToggleSave: () => void;
  onPrimaryAction: () => void;
}

/**
 * Portrait 2-column (mobile) / 3-4 column (desktop) bookstore card.
 */
export function BookCard({
  book,
  owned,
  saved,
  offline,
  inBag,
  lastReadPage,
  onToggleSave,
  onPrimaryAction,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const pct = accessible && lastReadPage > 1 ? computeReadingPercent(lastReadPage, book.page_count) : 0;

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

        {/* Top-left access/price badge */}
        <span
          className={`pointer-events-none absolute left-5 top-5 rounded-full px-2 py-0.5 text-[10px] font-bold shadow ${
            accessible ? 'bg-canvas/90 text-answered' : 'bg-canvas/90 text-warning'
          }`}
        >
          {book.is_free ? 'Free' : owned ? 'Owned' : formatPrice(book.price_cents, book.currency)}
        </span>

        {/* Top-right wishlist heart button (inspired by grace_book_store) */}
        <button
          type="button"
          aria-label={saved ? `Remove ${book.title} from saved books` : `Save ${book.title} for later`}
          aria-pressed={saved}
          onClick={onToggleSave}
          className={`absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-canvas/85 backdrop-blur-sm transition-colors hover:bg-canvas ${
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
            className={`inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-opacity hover:opacity-95 ${
              accessible
                ? 'bg-accent text-accent-ink'
                : inBag
                  ? 'border border-accent bg-accent/15 text-accent'
                  : 'bg-elevated text-primary hover:border hover:border-accent'
            }`}
          >
            {accessible ? (
              lastReadPage > 1 ? `Resume p.${lastReadPage}` : 'Read'
            ) : inBag ? (
              <>
                <Check className="h-3.5 w-3.5" /> In Bag
              </>
            ) : (
              <>
                <ShoppingBag className="h-3.5 w-3.5" /> Add to Bag
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Horizontal list row variant for My Library and compact list browsing.
 */
export function BookListRow({
  book,
  owned,
  saved,
  offline,
  inBag,
  lastReadPage,
  onToggleSave,
  onPrimaryAction,
}: BookItemProps) {
  const accessible = book.is_free || owned;
  const pct = accessible && lastReadPage > 1 ? computeReadingPercent(lastReadPage, book.page_count) : 0;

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
          <span className={`font-bold ${accessible ? 'text-answered' : 'text-warning'}`}>
            {book.is_free ? 'Free' : owned ? 'Owned' : formatPrice(book.price_cents, book.currency)}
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
          {book.publish_year ? ` · ${book.publish_year}` : ''} · {book.page_count}p
        </p>

        {pct > 0 && (
          <div className="flex items-center gap-2 pt-1">
            <div className="h-1 w-24 overflow-hidden rounded-full bg-elevated">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[10px] text-secondary tabular-nums">{pct}%</span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={saved ? `Remove ${book.title} from saved books` : `Save ${book.title} for later`}
          aria-pressed={saved}
          onClick={onToggleSave}
          className={`flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated ${
            saved ? 'text-accent' : 'text-secondary hover:text-primary'
          }`}
        >
          <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onPrimaryAction}
          className={`min-h-[38px] rounded-full px-3.5 text-xs font-semibold ${
            accessible
              ? 'bg-accent text-accent-ink'
              : inBag
                ? 'border border-accent bg-accent/15 text-accent'
                : 'bg-elevated text-primary'
          }`}
        >
          {accessible ? (lastReadPage > 1 ? 'Resume' : 'Read') : inBag ? 'In Bag' : 'Add'}
        </button>
      </div>
    </article>
  );
}
