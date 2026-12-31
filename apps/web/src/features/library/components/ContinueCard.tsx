import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { estimateReadingTimeLabel, type BookSummary } from '@christian-hub/shared';
import { BookCover } from './BookCover';
import { ProgressBar } from './ProgressBar';

/**
 * Hero element on Library Home (SRS §13.1, §14.1, §15.2):
 * - When a reader has a book in progress, it is the LARGEST element on Home with one-tap Resume.
 * - For a new reader, displays a calm "Start here" card instead.
 */
export function ContinueCard({
  book,
  lastReadPage,
  isNewReader = false,
}: {
  book: BookSummary;
  lastReadPage: number;
  isNewReader?: boolean;
}) {
  const readingTime = estimateReadingTimeLabel(book.page_count);
  const href = isNewReader
    ? `/library/${encodeURIComponent(book.id)}`
    : `/library/${encodeURIComponent(book.id)}/read`;

  return (
    <section
      aria-label={isNewReader ? 'Start reading' : 'Continue reading'}
      className="rounded-2xl border border-border bg-surface p-5 sm:p-7"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-8">
        <Link
          to={`/library/${encodeURIComponent(book.id)}`}
          className="mx-auto w-28 shrink-0 sm:mx-0 sm:w-36"
        >
          <BookCover
            title={book.title}
            author={book.author}
            publishYear={book.publish_year}
            coverUrl={book.cover_url ? book.cover_url.replace('-M.jpg', '-L.jpg') : null}
            theme={book.cover_theme}
            size="md"
          />
        </Link>

        <div className="flex flex-1 flex-col gap-3 text-center sm:text-left">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            {isNewReader ? 'Start here' : 'Continue reading'}
          </p>

          <div className="space-y-1">
            <Link
              to={`/library/${encodeURIComponent(book.id)}`}
              className="font-serif text-2xl font-bold leading-snug text-primary hover:underline sm:text-3xl"
            >
              {book.title}
            </Link>
            <p className="text-sm text-secondary">
              {book.author}
              {readingTime ? ` · ${readingTime}` : ''}
            </p>
          </div>

          {!isNewReader && book.page_count > 0 && (
            <ProgressBar
              currentPage={lastReadPage}
              totalPages={book.page_count}
              className="mx-auto w-full max-w-md sm:mx-0"
            />
          )}

          {isNewReader && book.why_read_this && (
            <p className="max-w-[54ch] text-sm leading-relaxed text-secondary">
              {book.why_read_this}
            </p>
          )}

          <div className="pt-1">
            <Link
              to={href}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-8 text-sm font-semibold text-accent-ink rr-motion hover:opacity-90 sm:w-auto"
            >
              <BookOpen className="h-4 w-4" />
              {isNewReader ? 'Start reading' : 'Resume'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
