import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Lock,
  NotebookPen,
  Search,
} from 'lucide-react';
import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  truncateExcerpt,
  type BookSummary,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  getReadingProgress,
  loadBookCatalog,
  saveReadingProgress,
} from '../lib/library-store';

type TierFilter = 'free' | 'paid' | 'all';

export function LibraryPage() {
  const { authUser } = useAuth();
  const { bookId } = useParams<{ bookId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isSampleData, setIsSampleData] = useState(false);
  const [loading, setLoading] = useState(true);

  // Catalog filters
  const [tier, setTier] = useState<TierFilter>('free');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');

  // Reader state
  const [page, setPage] = useState(1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [fontScale, setFontScale] = useState(100);
  const [quoteText, setQuoteText] = useState('');

  useEffect(() => {
    let active = true;
    void loadBookCatalog().then((res) => {
      if (!active) return;
      setBooks(res.books);
      setIsSampleData(res.isSampleData);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeBook = useMemo(
    () => (bookId ? books.find((b) => b.id === bookId) ?? null : null),
    [books, bookId]
  );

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
  }, [activeBook, searchParams]);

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

  // READER VIEW (/library/:bookId)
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

    if (!activeBook.is_free) {
      return (
        <section className="space-y-4 rounded-xl border border-border bg-surface p-6">
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
          </button>
          <div className="flex items-start gap-3">
            <Lock className="mt-1 h-6 w-6 text-warning" />
            <div className="space-y-1">
              <h2 className="text-xl font-bold">{activeBook.title}</h2>
              <p className="text-sm text-secondary">{activeBook.author}</p>
              <p className="pt-2 text-xs text-secondary">
                Paid Bookstore checkout (`Chapa` / `Stripe`) and 15-minute signed Cloudflare R2 PDF
                delivery launch in <strong>Phase 3 (`FR-LIB-03, 05`)</strong>.
              </p>
            </div>
          </div>
        </section>
      );
    }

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
          <div className="flex items-center gap-2">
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
          </p>
        </header>

        {!activeBook.has_text_layer && (
          <div role="status" className="rounded-lg bg-warning/10 p-3 text-xs text-warning">
            This PDF is scanned/image-only; automatic text quote selection is unavailable.
          </div>
        )}

        {activeBook.pdf_url ? (
          <iframe
            title={activeBook.title}
            src={`${activeBook.pdf_url}#page=${page}`}
            className="h-[68vh] w-full rounded-xl border border-border bg-surface"
          />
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

        {/* Save Quote to Notebook (FR-LIB-04) */}
        {activeBook.has_text_layer && (
          <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
              Save Quote to Notebook (Page {page})
            </h3>
            <textarea
              value={quoteText}
              onChange={(e) => setQuoteText(e.target.value)}
              rows={2}
              placeholder="Paste or select text from the page above (up to 1,000 chars private)…"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSaveQuoteToNotebook()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white"
              >
                <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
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

  // CATALOG VIEW (/library)
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">PDF Bookstore &amp; Library</h2>
        <p className="text-xs text-secondary">
          Free Classics stream cleanly in Phase 1; Paid Bookstore unlocks in Phase 3.
        </p>
      </div>

      {isSampleData && (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Showing public-domain preview books until PDF objects are published in Cloudflare R2 &amp;
          Supabase (`books`).
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['free', 'Free Classics'],
            ['paid', 'Paid Bookstore (P3)'],
            ['all', 'All'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tier === id}
            onClick={() => setTier(id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              tier === id ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-secondary'
            }`}
          >
            {label}
          </button>
        ))}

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
      </div>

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
            return (
              <article
                key={book.id}
                className="flex flex-col rounded-xl border border-border bg-surface p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      book.is_free ? 'bg-answered/15 text-answered' : 'bg-warning/15 text-warning'
                    }`}
                  >
                    {book.is_free ? 'Free' : `Paid · ${(book.price_cents / 100).toFixed(2)} ${book.currency}`}
                  </span>
                  <span className="text-[11px] text-secondary">{book.category}</span>
                </div>
                <h3 className="text-sm font-bold leading-snug">{book.title}</h3>
                <p className="text-xs text-secondary">{book.author}</p>
                <p className="line-clamp-2 flex-1 text-xs text-secondary">{book.description}</p>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-secondary">
                    {book.page_count}p
                    {book.is_free && prog.last_read_page > 1 ? ` · p.${prog.last_read_page}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/library/${encodeURIComponent(book.id)}`)}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {book.is_free ? (prog.last_read_page > 1 ? 'Resume' : 'Read') : 'Preview Info'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
