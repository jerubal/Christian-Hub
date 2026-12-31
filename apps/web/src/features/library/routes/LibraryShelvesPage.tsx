import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, HardDrive, Highlighter, Trash2 } from 'lucide-react';
import {
  formatBytes,
  type BookHighlightRecord,
  type BookSummary,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { loadActiveEntitlements } from '../../../lib/library-store';
import { BookListRow } from '../components/BookCard';
import { LibraryEmptyShelf, LibrarySkeleton } from '../components/LibraryStates';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import {
  LIBRARY_STATE_CHANGED,
  STORE_ENABLED,
  deleteBookHighlight,
  getAllReadingProgressMap,
  getLibraryCatalog,
  getOfflineLibraryUsage,
  getReadingProgress,
  getShelfMap,
  listBookHighlights,
  removeOfflineBook,
  toggleWishlistBook,
} from '../data/library-repository';

type ShelvesTab = 'want_to_read' | 'reading' | 'finished' | 'purchased' | 'highlights' | 'downloads';

/**
 * Personal Shelves, Highlights & Downloads (`/library/shelves`) — SRS §3, §4.4, §4.5:
 * - Want to read, Reading, Finished, Purchased (P3) (LIB-PER-01)
 * - Private highlights & notes with jump-to-page links (LIB-PER-05)
 * - Downloads list with total storage used & remove action (LIB-OFF-03)
 */
export function LibraryShelvesPage() {
  const { authUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as ShelvesTab | null;
  const tab: ShelvesTab =
    rawTab && ['want_to_read', 'reading', 'finished', 'purchased', 'highlights', 'downloads'].includes(rawTab)
      ? rawTab
      : 'want_to_read';

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [entitlements, setEntitlements] = useState<Set<string>>(new Set());
  const [shelfMap, setShelfMap] = useState(() => getShelfMap());
  const [highlights, setHighlights] = useState<BookHighlightRecord[]>(() => listBookHighlights());
  const [usage, setUsage] = useState<{
    totalBytes: number;
    count: number;
    byBook: Record<string, number>;
  }>({ totalBytes: 0, count: 0, byBook: {} });
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const [catRes, entRes, offUsage] = await Promise.all([
      getLibraryCatalog(),
      loadActiveEntitlements(authUser?.id),
      getOfflineLibraryUsage(),
    ]);
    setBooks(catRes.books);
    setEntitlements(entRes);
    setShelfMap(getShelfMap());
    setHighlights(listBookHighlights());
    setUsage(offUsage);
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const listener = () => void reload();
    window.addEventListener(LIBRARY_STATE_CHANGED, listener);
    return () => window.removeEventListener(LIBRARY_STATE_CHANGED, listener);
  }, [reload]);

  const progressMap = getAllReadingProgressMap();
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const shelfBooks = useMemo(() => {
    if (tab === 'want_to_read') {
      return books.filter((b) => shelfMap[b.id] === 'want_to_read');
    }
    if (tab === 'reading') {
      return books.filter(
        (b) => shelfMap[b.id] === 'reading' || (progressMap[b.id]?.last_read_page ?? 0) > 1
      );
    }
    if (tab === 'finished') {
      return books.filter((b) => shelfMap[b.id] === 'finished');
    }
    if (tab === 'purchased') {
      return books.filter((b) => entitlements.has(b.id) || shelfMap[b.id] === 'purchased');
    }
    if (tab === 'downloads') {
      return books.filter((b) => b.id in usage.byBook);
    }
    return [];
  }, [tab, books, shelfMap, progressMap, entitlements, usage.byBook]);

  const tabs: Array<[ShelvesTab, string]> = [
    ['reading', 'Reading'],
    ['want_to_read', 'Want to read'],
    ['finished', 'Finished'],
    ...(STORE_ENABLED || entitlements.size > 0 ? ([['purchased', 'Purchased']] as Array<[ShelvesTab, string]>) : []),
    ['downloads', `Downloads (${usage.count})`],
    ['highlights', `Highlights (${highlights.length})`],
  ];

  return (
    <ReadingRoomShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link to="/library" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Library
            </Link>
            <h2 className="font-serif text-3xl font-bold tracking-tight text-primary">My shelves</h2>
          </div>
        </div>

      <nav aria-label="Shelves" className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setSearchParams({ tab: id }, { replace: true })}
            className={`min-h-[42px] rounded-full border px-4 text-xs font-semibold transition-colors ${
              tab === id
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-border bg-surface text-secondary hover:text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {loading && <LibrarySkeleton />}

      {!loading && tab === 'highlights' && (
        highlights.length === 0 ? (
          <LibraryEmptyShelf
            icon={<Highlighter className="h-8 w-8" />}
            title="No highlights yet"
            description="Open any book, select a passage, and save a colored highlight with your private note."
          />
        ) : (
          <div className="space-y-3">
            {highlights.map((hl) => {
              const book = bookById.get(hl.book_id);
              return (
                <article
                  key={hl.id}
                  className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/library/${encodeURIComponent(hl.book_id)}/read?page=${hl.page_number}`}
                      className="font-bold text-accent hover:underline"
                    >
                      {book?.title ?? 'Book'} · Page {hl.page_number}
                    </Link>
                    <button
                      type="button"
                      aria-label="Delete highlight"
                      onClick={() => {
                        deleteBookHighlight(hl.id, authUser?.id);
                        setHighlights(listBookHighlights());
                      }}
                      className="inline-flex items-center gap-1 text-danger hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                  <blockquote className="border-l-2 border-accent pl-3 font-serif text-sm italic text-primary">
                    “{hl.quote_text}”
                  </blockquote>
                  {hl.note_text && <p className="text-secondary">{hl.note_text}</p>}
                </article>
              );
            })}
          </div>
        )
      )}

      {!loading && tab === 'downloads' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-4 text-xs">
            <span className="flex items-center gap-2 text-secondary">
              <HardDrive className="h-4 w-4 text-accent" />
              Storage used: <strong className="text-primary">{formatBytes(usage.totalBytes)}</strong> ({usage.count} downloaded)
            </span>
          </div>
          {shelfBooks.length === 0 ? (
            <LibraryEmptyShelf
              title="No downloaded books"
              description="Built-in reading excerpts work offline automatically. Downloaded PDF editions appear here with storage usage."
            />
          ) : (
            <div className="space-y-2.5">
              {shelfBooks.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs">
                  <Link to={`/library/${encodeURIComponent(b.id)}/read`} className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-primary hover:underline">{b.title}</p>
                    <p className="text-secondary">{b.author} · {formatBytes(usage.byBook[b.id] ?? 0)}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void removeOfflineBook(b.id)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-danger/40 px-4 font-semibold text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!loading && tab !== 'highlights' && tab !== 'downloads' && (
        shelfBooks.length === 0 ? (
          <LibraryEmptyShelf
            title={`Your “${tab.replace(/_/g, ' ')}” shelf is empty`}
            description="Browse the catalog to add books to your reading shelves."
          />
        ) : (
          <div className="space-y-2.5">
            {shelfBooks.map((b) => (
              <BookListRow
                key={b.id}
                book={b}
                owned={entitlements.has(b.id)}
                saved={shelfMap[b.id] === 'want_to_read'}
                offline={b.id in usage.byBook}
                inBag={false}
                storeEnabled={STORE_ENABLED}
                lastReadPage={getReadingProgress(b.id).last_read_page}
                onToggleSave={() => {
                  toggleWishlistBook(b.id);
                  setShelfMap(getShelfMap());
                }}
                onPrimaryAction={() =>
                  navigate(
                    b.source_kind === 'openlibrary'
                      ? `/library/${encodeURIComponent(b.id)}`
                      : `/library/${encodeURIComponent(b.id)}/read`
                  )
                }
              />
            ))}
          </div>
        )
      )}
      </div>
    </ReadingRoomShell>
  );
}
