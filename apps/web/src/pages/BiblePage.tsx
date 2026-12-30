import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bookmark,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Flame,
  Highlighter,
  Maximize2,
  Minimize2,
  NotebookPen,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CURATED_READING_PLANS,
  HIGHLIGHT_COLORS,
  NEW_TESTAMENT_BOOKS,
  OLD_TESTAMENT_BOOKS,
  OSIS_BOOKS,
  formatOsisDisplay,
  parseOsisRange,
  searchBibleBundle,
  splitHighlightSegments,
  type BibleBundle,
  type HighlightColor,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  BUNDLED_TRANSLATIONS,
  createTag,
  deleteHighlight,
  listBookmarks,
  listHighlightTagMap,
  listHighlights,
  listTags,
  loadBibleBundle,
  saveHighlight,
  searchBibleOnlineFts,
  syncBibleStudyData,
  toggleBookmark,
  toggleHighlightTag,
  type OnlineBibleSearchHit,
} from '../lib/bible-store';
import type { LocalBibleTag, LocalBookmark, LocalHighlight } from '../lib/db';
import {
  enrollInPlan,
  loadAllPlanProgress,
  togglePlanDayComplete,
  type LocalPlanProgress,
} from '../lib/plans-store';

const COLOR_SWATCH: Readonly<Record<HighlightColor, string>> = {
  yellow: 'bg-yellow-300/45 border-yellow-500/60',
  green: 'bg-emerald-300/40 border-emerald-500/60',
  blue: 'bg-sky-300/40 border-sky-500/60',
  pink: 'bg-pink-300/40 border-pink-500/60',
  purple: 'bg-purple-300/40 border-purple-500/60',
};

const COLOR_DOT: Readonly<Record<HighlightColor, string>> = {
  yellow: 'bg-yellow-400',
  green: 'bg-emerald-500',
  blue: 'bg-sky-500',
  pink: 'bg-pink-500',
  purple: 'bg-purple-500',
};

type BibleTab = 'read' | 'search' | 'saved' | 'plans';

export function BiblePage() {
  const { authUser, preferences } = useAuth();
  const params = useParams<{ translation?: string; osis?: string }>();
  const navigate = useNavigate();

  const initialTranslation = (
    params.translation?.toUpperCase() ||
    preferences?.default_translation ||
    'WEB'
  );
  const initialParsed = params.osis ? parseOsisRange(params.osis) : null;

  const [tab, setTab] = useState<BibleTab>('read');
  const [translation, setTranslation] = useState(
    initialTranslation === 'KJV' ? 'KJV' : 'WEB'
  );
  const [book, setBook] = useState(initialParsed?.start.book ?? 'JHN');
  const [chapter, setChapter] = useState(initialParsed?.start.chapter ?? 3);
  const [focusVerse, setFocusVerse] = useState<number | null>(
    initialParsed?.start.verse ?? null
  );
  const [fontScale, setFontScale] = useState(110);
  const [readingMode, setReadingMode] = useState(false);

  const [bundle, setBundle] = useState<BibleBundle | null>(null);
  const [parallelEnabled, setParallelEnabled] = useState(false);
  const [parallelBundle, setParallelBundle] = useState<BibleBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Reading Plans state (FR-BIB-06)
  const [planProgressMap, setPlanProgressMap] = useState<Record<string, LocalPlanProgress>>({});
  const [graceFreeze, setGraceFreeze] = useState(true);

  const [selectedVerse, setSelectedVerse] = useState<number | null>(null);
  const [rangeEndVerse, setRangeEndVerse] = useState<number | null>(null);
  const [highlights, setHighlights] = useState<LocalHighlight[]>([]);
  const [bookmarks, setBookmarks] = useState<LocalBookmark[]>([]);
  const [tags, setTags] = useState<LocalBibleTag[]>([]);
  const [highlightTagMap, setHighlightTagMap] = useState<Map<string, string[]>>(new Map());
  const [newTagInput, setNewTagInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Search state
  const [query, setQuery] = useState('');
  const [searchTestament, setSearchTestament] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [searchBook, setSearchBook] = useState('');
  const [useOnlineFts, setUseOnlineFts] = useState(false);
  const [onlineHits, setOnlineHits] = useState<OnlineBibleSearchHit[]>([]);
  const [onlineSearchErr, setOnlineSearchErr] = useState<string | null>(null);
  const [onlineSearching, setOnlineSearching] = useState(false);

  // Saved filter state
  const [savedColorFilter, setSavedColorFilter] = useState<HighlightColor | 'all'>('all');
  const [savedTagFilter, setSavedTagFilter] = useState<string>('all');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  }, []);

  const reloadStudyData = useCallback(async () => {
    const [hl, bm, tg, tm] = await Promise.all([
      listHighlights(),
      listBookmarks(),
      listTags(),
      listHighlightTagMap(),
    ]);
    setHighlights(hl);
    setBookmarks(bm);
    setTags(tg);
    setHighlightTagMap(tm);
  }, []);

  useEffect(() => {
    void reloadStudyData();
  }, [reloadStudyData]);

  // Drain pending Bible highlights/bookmarks & pull remote state when signed in / online (FR-BIB-03)
  useEffect(() => {
    if (!authUser?.id) return;
    const runSync = () => {
      void syncBibleStudyData(authUser.id).then((res) => {
        if (res.pushed > 0 || res.pulled > 0) void reloadStudyData();
      });
    };
    runSync();
    window.addEventListener('online', runSync);
    return () => window.removeEventListener('online', runSync);
  }, [authUser?.id, reloadStudyData]);

  // Online Postgres FTS fallback search (FR-BIB-04)
  useEffect(() => {
    if (!useOnlineFts || tab !== 'search' || query.trim().length < 2) {
      setOnlineHits([]);
      setOnlineSearchErr(null);
      return;
    }
    let active = true;
    setOnlineSearching(true);
    setOnlineSearchErr(null);
    const timer = window.setTimeout(() => {
      void searchBibleOnlineFts({
        translation,
        query,
        book: searchBook || undefined,
        limit: 50,
      }).then((res) => {
        if (!active) return;
        setOnlineHits(res.hits);
        setOnlineSearchErr(res.error);
        setOnlineSearching(false);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [useOnlineFts, tab, query, translation, searchBook]);

  useEffect(() => {
    void loadAllPlanProgress(authUser?.id).then(setPlanProgressMap);
  }, [authUser?.id]);

  const parallelCode = translation === 'WEB' ? 'KJV' : 'WEB';
  useEffect(() => {
    if (!parallelEnabled) return;
    let active = true;
    void loadBibleBundle(parallelCode).then((loaded) => {
      if (active) setParallelBundle(loaded);
    });
    return () => {
      active = false;
    };
  }, [parallelEnabled, parallelCode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    void loadBibleBundle(translation)
      .then((loaded) => {
        if (!active) return;
        setBundle(loaded);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load Bible translation.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [translation]);

  // Sync deep-link URL params when route changes
  useEffect(() => {
    if (params.translation) {
      const upper = params.translation.toUpperCase();
      if (upper === 'WEB' || upper === 'KJV') setTranslation(upper);
    }
    if (params.osis) {
      const parsed = parseOsisRange(params.osis);
      if (parsed) {
        setBook(parsed.start.book);
        setChapter(parsed.start.chapter);
        setFocusVerse(parsed.start.verse);
        setSelectedVerse(parsed.start.verse);
        setTab('read');
      }
    }
  }, [params.translation, params.osis]);

  // Scroll focused verse into view once chapter renders
  useEffect(() => {
    if (!focusVerse || tab !== 'read' || loading) return;
    const el = document.getElementById(`verse-${focusVerse}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusVerse, book, chapter, tab, loading]);

  const chapterList = useMemo(() => {
    const chMap = bundle?.books[book];
    if (!chMap) return [1];
    return Object.keys(chMap)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
  }, [bundle, book]);

  const verses = useMemo(() => {
    return bundle?.books[book]?.[String(chapter)] ?? [];
  }, [bundle, book, chapter]);

  const parallelVerses = useMemo(() => {
    return parallelBundle?.books[book]?.[String(chapter)] ?? [];
  }, [parallelBundle, book, chapter]);

  const highlightByOsis = useMemo(() => {
    const map = new Map<string, LocalHighlight>();
    for (const hl of highlights) {
      map.set(hl.osis_range, hl);
      const parsed = parseOsisRange(hl.osis_range);
      if (parsed && parsed.end && parsed.start.book === parsed.end.book && parsed.start.chapter === parsed.end.chapter) {
        const lo = Math.min(parsed.start.verse, parsed.end.verse);
        const hi = Math.max(parsed.start.verse, parsed.end.verse);
        for (let v = lo; v <= hi; v += 1) {
          map.set(`${parsed.start.book}.${parsed.start.chapter}.${v}`, hl);
        }
      }
    }
    return map;
  }, [highlights]);

  const bookmarkSet = useMemo(() => {
    return new Set(bookmarks.map((b) => b.osis_id));
  }, [bookmarks]);

  const searchResults = useMemo(() => {
    if (!bundle || tab !== 'search' || query.trim().length < 2) {
      return { hits: [], total: 0, terms: [] as string[], latencyMs: null as number | null };
    }
    const start = performance.now();
    const res = searchBibleBundle(bundle, {
      query,
      testament: searchTestament,
      book: searchBook || undefined,
      limit: 60,
    });
    const latencyMs = Math.round(performance.now() - start);
    return {
      hits: res.hits,
      total: res.total,
      terms: res.hits[0]?.matched_terms ?? [],
      latencyMs,
    };
  }, [bundle, tab, query, searchTestament, searchBook]);

  const filteredHighlights = useMemo(() => {
    return highlights.filter((hl) => {
      if (savedColorFilter !== 'all' && hl.color !== savedColorFilter) return false;
      if (savedTagFilter !== 'all') {
        const assigned = highlightTagMap.get(hl.id) ?? [];
        if (!assigned.includes(savedTagFilter)) return false;
      }
      return true;
    });
  }, [highlights, savedColorFilter, savedTagFilter, highlightTagMap]);

  const jumpTo = (nextBook: string, nextChapter: number, verse?: number) => {
    setBook(nextBook);
    setChapter(nextChapter);
    setFocusVerse(verse ?? null);
    setSelectedVerse(verse ?? null);
    setTab('read');
    const osis = `${nextBook}.${nextChapter}.${verse ?? 1}`;
    navigate(`/bible/${translation}/${osis}`, { replace: true });
  };

  const stepChapter = (delta: -1 | 1) => {
    const idx = chapterList.indexOf(chapter);
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < chapterList.length) {
      const target = chapterList[nextIdx];
      if (target) jumpTo(book, target);
      return;
    }
    const order = [...OLD_TESTAMENT_BOOKS, ...NEW_TESTAMENT_BOOKS];
    const bIdx = order.indexOf(book);
    const nextBook = order[bIdx + delta];
    if (!nextBook || !bundle?.books[nextBook]) return;
    const nextChapters = Object.keys(bundle.books[nextBook]!)
      .map(Number)
      .sort((a, b) => a - b);
    const targetChapter = delta === 1 ? nextChapters[0] : nextChapters[nextChapters.length - 1];
    if (targetChapter) jumpTo(nextBook, targetChapter);
  };

  const activeOsis = selectedVerse
    ? rangeEndVerse && rangeEndVerse > selectedVerse
      ? `${book}.${chapter}.${selectedVerse}-${rangeEndVerse}`
      : `${book}.${chapter}.${selectedVerse}`
    : null;
  const activeText = selectedVerse
    ? rangeEndVerse && rangeEndVerse > selectedVerse
      ? verses
          .slice(selectedVerse - 1, rangeEndVerse)
          .filter(Boolean)
          .join(' ')
      : verses[selectedVerse - 1] ?? ''
    : '';
  const activeHighlight = activeOsis ? highlightByOsis.get(activeOsis) : undefined;
  const activeTagIds = activeHighlight ? highlightTagMap.get(activeHighlight.id) ?? [] : [];

  const handleHighlight = async (color: HighlightColor) => {
    if (!activeOsis) return;
    await saveHighlight({
      osis_range: activeOsis,
      translation_code: translation,
      color,
      userId: authUser?.id,
    });
    await reloadStudyData();
    showToast(`Highlighted ${formatOsisDisplay(activeOsis)}`);
  };

  const handleRemoveHighlight = async () => {
    if (!activeHighlight) return;
    await deleteHighlight(activeHighlight.id, authUser?.id);
    await reloadStudyData();
    showToast('Highlight removed');
  };

  const handleBookmark = async () => {
    if (!activeOsis) return;
    const res = await toggleBookmark({
      osis_id: activeOsis,
      translation_code: translation,
      label: formatOsisDisplay(activeOsis),
      userId: authUser?.id,
    });
    await reloadStudyData();
    showToast(res.saved ? 'Bookmark saved' : 'Bookmark removed');
  };

  const handleAddTag = async () => {
    const clean = newTagInput.trim();
    if (!clean || !activeOsis) return;
    let hl = activeHighlight;
    if (!hl) {
      hl = await saveHighlight({
        osis_range: activeOsis,
        translation_code: translation,
        color: 'yellow',
        userId: authUser?.id,
      });
    }
    const tag = await createTag(clean, authUser?.id);
    await toggleHighlightTag(hl.id, tag.id, authUser?.id);
    setNewTagInput('');
    await reloadStudyData();
  };

  const handleCopy = async () => {
    if (!activeOsis || !activeText) return;
    const formatted = `"${activeText}" — ${formatOsisDisplay(activeOsis)} (${translation})`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast('Verse copied');
    } catch {
      showToast('Clipboard unavailable');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Tabs */}
      {!readingMode && (
        <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">Bible</h2>
          <p className="mt-0.5 text-xs text-secondary">
            Offline bundle · {translation} {bundle ? `(${Object.keys(bundle.books).length} books)` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Select Bible translation"
            value={translation}
            onChange={(e) => {
              const next = e.target.value;
              setTranslation(next);
              navigate(`/bible/${next}/${book}.${chapter}.${focusVerse ?? 1}`, { replace: true });
            }}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-primary"
          >
            {BUNDLED_TRANSLATIONS.map((tr) => (
              <option key={tr.code} value={tr.code}>
                {tr.code}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-lg border border-border bg-surface">
            <button
              type="button"
              aria-label="Decrease font size"
              onClick={() => setFontScale((s) => Math.max(85, s - 15))}
              className="px-2.5 py-1.5 text-xs font-bold hover:bg-canvas"
            >
              A-
            </button>
            <button
              type="button"
              aria-label="Increase font size"
              onClick={() => setFontScale((s) => Math.min(200, s + 15))}
              className="border-l border-border px-2.5 py-1.5 text-xs font-bold hover:bg-canvas"
            >
              A+
            </button>
          </div>
        </div>
      </div>

      <div role="tablist" aria-label="Bible tools" className="grid grid-cols-4 gap-1 rounded-full border border-border bg-surface p-1">
        {(
          [
            ['read', 'Read'],
            ['search', 'Search'],
            ['saved', `Saved (${highlights.length + bookmarks.length})`],
            ['plans', 'Plans'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] rounded-full text-xs font-semibold transition-all ${
              tab === id ? 'bg-accent text-accent-ink shadow-sm' : 'text-secondary hover:text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
        </>
      )}

      {toast && (
        <div role="status" aria-live="polite" className="rounded-lg bg-accent/10 px-3 py-2 text-xs font-medium text-accent">
          {toast}
        </div>
      )}

      {loading && (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-6">
          <div className="h-5 w-40 animate-pulse rounded bg-canvas" />
          <div className="h-4 w-full animate-pulse rounded bg-canvas" />
          <div className="h-4 w-11/12 animate-pulse rounded bg-canvas" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-canvas" />
          <p className="pt-2 text-xs text-secondary">Loading offline {translation} Bible into IndexedDB…</p>
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-5 text-sm text-danger">
          {loadError}
        </div>
      )}

      {/* READ TAB */}
      {!loading && !loadError && tab === 'read' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3">
            <div className="flex items-center gap-2">
              <select
                aria-label="Select book"
                value={book}
                onChange={(e) => jumpTo(e.target.value, 1)}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium text-primary"
              >
                <optgroup label="Old Testament">
                  {OLD_TESTAMENT_BOOKS.map((code) => (
                    <option key={code} value={code}>
                      {OSIS_BOOKS[code]}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="New Testament">
                  {NEW_TESTAMENT_BOOKS.map((code) => (
                    <option key={code} value={code}>
                      {OSIS_BOOKS[code]}
                    </option>
                  ))}
                </optgroup>
              </select>

              <select
                aria-label="Select chapter"
                value={chapter}
                onChange={(e) => jumpTo(book, Number(e.target.value))}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-medium text-primary"
              >
                {chapterList.map((num) => (
                  <option key={num} value={num}>
                    Ch. {num}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={readingMode}
                onClick={() => setReadingMode((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-full border px-3 text-xs font-semibold ${
                  readingMode
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-border bg-canvas text-primary hover:bg-surface'
                }`}
              >
                {readingMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {readingMode ? 'Exit Focus' : 'Focus'}
              </button>
              <button
                type="button"
                aria-pressed={parallelEnabled}
                onClick={() => setParallelEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                  parallelEnabled
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-border bg-canvas text-primary hover:bg-surface'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" /> Parallel ({parallelCode})
              </button>
              <button
                type="button"
                aria-label="Previous chapter"
                onClick={() => stepChapter(-1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border hover:bg-canvas"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next chapter"
                onClick={() => stepChapter(1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border hover:bg-canvas"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <article
            className="rounded-xl border border-border bg-surface p-5 font-serif leading-[1.75] sm:p-7"
            style={{ fontSize: `${fontScale}%` }}
          >
            <h3 className="mb-4 font-sans text-lg font-bold">
              {OSIS_BOOKS[book]} {chapter}{' '}
              <span className="text-xs font-medium text-secondary">({translation})</span>
            </h3>

            <div className={parallelEnabled ? 'space-y-3' : 'space-y-2 max-w-[70ch]'}>
              {verses.map((text, idx) => {
                if (!text) return null;
                const verseNum = idx + 1;
                const osis = `${book}.${chapter}.${verseNum}`;
                const hl = highlightByOsis.get(osis);
                const isSelected = selectedVerse === verseNum;
                const isBookmarked = bookmarkSet.has(osis);
                const assignedTags = hl ? highlightTagMap.get(hl.id) ?? [] : [];
                const secondText = parallelEnabled ? parallelVerses[idx] : null;

                return (
                  <button
                    key={osis}
                    id={`verse-${verseNum}`}
                    type="button"
                    onClick={() => {
                      setSelectedVerse((cur) => (cur === verseNum ? null : verseNum));
                      setRangeEndVerse(null);
                    }}
                    className={`block w-full rounded-md border border-transparent px-2 py-1 text-left transition-colors ${
                      hl ? COLOR_SWATCH[hl.color] : 'hover:bg-canvas'
                    } ${isSelected ? 'ring-2 ring-accent' : ''}`}
                  >
                    <div className={parallelEnabled ? 'grid gap-2 md:grid-cols-2' : ''}>
                      <div>
                        <sup className="mr-1.5 font-sans text-[0.65em] font-semibold text-accent">
                          {verseNum}
                        </sup>
                        <span>{text}</span>
                        {isBookmarked && (
                          <Bookmark className="ml-1.5 inline h-3.5 w-3.5 fill-accent text-accent" aria-label="Bookmarked" />
                        )}
                      </div>
                      {parallelEnabled && (
                        <div className="border-t border-border/60 pt-1 text-secondary md:border-l md:border-t-0 md:pl-3 md:pt-0">
                          <span className="mr-1 font-sans text-[0.65em] font-semibold uppercase text-accent">
                            {parallelCode}
                          </span>
                          <span>{secondText ?? '—'}</span>
                        </div>
                      )}
                    </div>
                    {assignedTags.length > 0 && (
                      <span className="mt-1 inline-flex flex-wrap gap-1 align-middle font-sans">
                        {assignedTags.map((tid) => {
                          const tagName = tags.find((t) => t.id === tid)?.name;
                          return tagName ? (
                            <span
                              key={tid}
                              className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent"
                            >
                              #{tagName}
                            </span>
                          ) : null;
                        })}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </article>

          {/* Selected Verse Action Bar */}
          {activeOsis && (
            <section
              aria-label={`Actions for ${formatOsisDisplay(activeOsis)}`}
              className="space-y-3 rounded-xl border border-accent/40 bg-surface p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{formatOsisDisplay(activeOsis)}</p>
                <div className="flex items-center gap-2">
                  {selectedVerse !== null && (
                    <label className="flex items-center gap-1 text-[11px] text-secondary">
                      Extend to v.
                      <select
                        aria-label="Extend highlight range to verse"
                        value={rangeEndVerse ?? selectedVerse}
                        onChange={(e) => {
                          const endV = Number(e.target.value);
                          setRangeEndVerse(endV > selectedVerse ? endV : null);
                        }}
                        className="rounded border border-border bg-canvas px-1.5 py-0.5 text-xs text-primary"
                      >
                        {verses.map((vText, i) => {
                          const vn = i + 1;
                          if (!vText || vn < selectedVerse || vn > selectedVerse + 15) return null;
                          return (
                            <option key={vn} value={vn}>
                              {vn}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    aria-label="Close verse actions"
                    onClick={() => {
                      setSelectedVerse(null);
                      setRangeEndVerse(null);
                    }}
                    className="rounded-full p-1 hover:bg-canvas"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1 text-xs text-secondary">
                  <Highlighter className="h-3.5 w-3.5" /> Highlight:
                </span>
                {HIGHLIGHT_COLORS.map((color) => {
                  const isActiveColor = activeHighlight?.color === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Highlight ${color}`}
                      aria-pressed={isActiveColor}
                      onClick={() => void handleHighlight(color)}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform ${COLOR_DOT[color]} ${
                        isActiveColor ? 'border-primary scale-110' : 'border-transparent'
                      }`}
                    >
                      {isActiveColor && <Check className="h-4 w-4 text-slate-900" aria-hidden="true" />}
                    </button>
                  );
                })}
                {activeHighlight && (
                  <button
                    type="button"
                    aria-label="Remove highlight"
                    onClick={() => void handleRemoveHighlight()}
                    className="rounded-lg border border-border px-2 py-1 text-xs text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder="Add topical tag (e.g. Anxiety, Faith)"
                  maxLength={40}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddTag();
                    }
                  }}
                  className="min-w-[200px] flex-1 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs text-primary"
                />
                <button
                  type="button"
                  onClick={() => void handleAddTag()}
                  className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-canvas"
                >
                  <Tag className="h-3.5 w-3.5" /> Add Tag
                </button>
              </div>

              {tags.length > 0 && activeHighlight && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tg) => {
                    const active = activeTagIds.includes(tg.id);
                    return (
                      <button
                        key={tg.id}
                        type="button"
                        aria-pressed={active}
                        onClick={async () => {
                          await toggleHighlightTag(activeHighlight.id, tg.id, authUser?.id);
                          await reloadStudyData();
                        }}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          active
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-border text-secondary'
                        }`}
                      >
                        #{tg.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleBookmark()}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-canvas"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  {bookmarkSet.has(activeOsis) ? 'Bookmarked' : 'Bookmark'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-canvas"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/notebook?ref=bible&translation=${translation}&osis=${activeOsis}`)
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
                >
                  <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const params = new URLSearchParams({
                      card: 'bible_verse',
                      title: `${formatOsisDisplay(activeOsis)} (${translation})`,
                      excerpt: activeText,
                      url: `/bible/${translation}/${activeOsis}`,
                    });
                    navigate(`/community?${params.toString()}`);
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-accent/40 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/10"
                >
                  Share to Chat
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SEARCH TAB */}
      {!loading && !loadError && tab === 'search' && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-secondary" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder='Search keywords or "exact phrase" (runs offline)'
                className="w-full rounded-lg border border-border bg-canvas py-2 pl-9 pr-3 text-sm text-primary"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by testament"
                value={searchTestament}
                onChange={(e) => setSearchTestament(e.target.value as 'ALL' | 'OT' | 'NT')}
                className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium"
              >
                <option value="ALL">All Books</option>
                <option value="OT">Old Testament</option>
                <option value="NT">New Testament</option>
              </select>
              <select
                aria-label="Filter by book"
                value={searchBook}
                onChange={(e) => setSearchBook(e.target.value)}
                className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium"
              >
                <option value="">Any Book</option>
                {[...OLD_TESTAMENT_BOOKS, ...NEW_TESTAMENT_BOOKS].map((code) => (
                  <option key={code} value={code}>
                    {OSIS_BOOKS[code]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 self-center text-xs text-secondary">
                <input
                  type="checkbox"
                  checked={useOnlineFts}
                  onChange={(e) => setUseOnlineFts(e.target.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
                Online Postgres FTS fallback
              </label>
              {!useOnlineFts && searchResults.latencyMs !== null && query.trim().length >= 2 && (
                <span className="self-center text-xs text-secondary">
                  {searchResults.total} match{searchResults.total === 1 ? '' : 'es'} in {searchResults.latencyMs}ms
                </span>
              )}
              {useOnlineFts && query.trim().length >= 2 && (
                <span className="self-center text-xs text-secondary">
                  {onlineSearching ? 'Searching Postgres…' : `${onlineHits.length} server matches`}
                </span>
              )}
            </div>
            {useOnlineFts && onlineSearchErr && (
              <p className="text-xs text-warning">{onlineSearchErr}</p>
            )}
          </div>

          {!useOnlineFts && query.trim().length >= 2 && searchResults.hits.length === 0 && (
            <p className="rounded-xl border border-border bg-surface p-5 text-sm text-secondary">
              No verses matched &ldquo;{query}&rdquo; in {translation}.
            </p>
          )}

          {useOnlineFts ? (
            <div className="space-y-2">
              {onlineHits.map((hit) => (
                <button
                  key={hit.osis_id}
                  type="button"
                  onClick={() => jumpTo(hit.book, hit.chapter, hit.verse)}
                  className="block w-full rounded-xl border border-border bg-surface p-4 text-left hover:border-accent"
                >
                  <p className="text-xs font-semibold text-accent">
                    {OSIS_BOOKS[hit.book] ?? hit.book} {hit.chapter}:{hit.verse} ({translation})
                  </p>
                  <p className="mt-1 font-serif text-sm leading-relaxed">{hit.text}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {searchResults.hits.map((hit) => (
                <button
                  key={hit.osis_id}
                  type="button"
                  onClick={() => jumpTo(hit.book, hit.chapter, hit.verse)}
                  className="block w-full rounded-xl border border-border bg-surface p-4 text-left hover:border-accent"
                >
                  <p className="text-xs font-semibold text-accent">
                    {hit.book_name} {hit.chapter}:{hit.verse} ({translation})
                  </p>
                  <p className="mt-1 font-serif text-sm leading-relaxed">
                    {splitHighlightSegments(hit.text, searchResults.terms).map((seg, i) =>
                      seg.match ? (
                        <mark key={i} className="rounded bg-yellow-300/60 px-0.5 text-primary">
                          {seg.text}
                        </mark>
                      ) : (
                        <span key={i}>{seg.text}</span>
                      )
                    )}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SAVED TAB */}
      {!loading && !loadError && tab === 'saved' && (
        <div className="space-y-5">
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Highlights ({filteredHighlights.length})</h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter highlights by color"
                  value={savedColorFilter}
                  onChange={(e) => setSavedColorFilter(e.target.value as HighlightColor | 'all')}
                  className="rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs"
                >
                  <option value="all">All colors</option>
                  {HIGHLIGHT_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter highlights by tag"
                  value={savedTagFilter}
                  onChange={(e) => setSavedTagFilter(e.target.value)}
                  className="rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs"
                >
                  <option value="all">All tags</option>
                  {tags.map((tg) => (
                    <option key={tg.id} value={tg.id}>
                      #{tg.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredHighlights.length === 0 ? (
              <p className="text-xs text-secondary">
                No highlights yet — tap any verse in the Read tab to highlight or tag it.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredHighlights.map((hl) => {
                  const parsed = parseOsisRange(hl.osis_range);
                  const assigned = highlightTagMap.get(hl.id) ?? [];
                  return (
                    <div
                      key={hl.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${COLOR_SWATCH[hl.color]}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (parsed) jumpTo(parsed.start.book, parsed.start.chapter, parsed.start.verse);
                        }}
                        className="text-left text-sm font-medium"
                      >
                        {formatOsisDisplay(hl.osis_range)}{' '}
                        <span className="text-xs text-secondary">({hl.translation_code})</span>
                        {assigned.map((tid) => {
                          const tName = tags.find((t) => t.id === tid)?.name;
                          return tName ? (
                            <span key={tid} className="ml-1.5 text-xs text-accent">
                              #{tName}
                            </span>
                          ) : null;
                        })}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove highlight for ${formatOsisDisplay(hl.osis_range)}`}
                        onClick={async () => {
                          await deleteHighlight(hl.id, authUser?.id);
                          await reloadStudyData();
                        }}
                        className="rounded p-1 text-danger hover:bg-danger/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold">Bookmarks ({bookmarks.length})</h3>
            {bookmarks.length === 0 ? (
              <p className="text-xs text-secondary">No bookmarks yet.</p>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => {
                  const parsed = parseOsisRange(bm.osis_id);
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => {
                        if (parsed) jumpTo(parsed.start.book, parsed.start.chapter, parsed.start.verse);
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2 text-left text-sm font-medium hover:border-accent"
                    >
                      <span>{bm.label}</span>
                      <span className="text-xs text-secondary">{bm.translation_code}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
      {/* READING PLANS TAB (FR-BIB-06) */}
      {!loading && !loadError && tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
            <span className="text-secondary">
              Streak timezone: <strong className="text-primary">{preferences?.timezone ?? 'UTC'}</strong>
            </span>
            <label className="flex items-center gap-2 text-secondary">
              <input
                type="checkbox"
                checked={graceFreeze}
                onChange={(e) => setGraceFreeze(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              24-hour grace freeze
            </label>
          </div>

          {CURATED_READING_PLANS.map((plan) => {
            const prog = planProgressMap[plan.id];
            const enrolled = Boolean(prog);
            const completedCount = prog?.completed_days.length ?? 0;
            const pct = Math.round((completedCount / plan.duration_days) * 100);

            return (
              <section key={plan.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-base font-bold">{plan.title}</h3>
                    <p className="text-xs text-secondary">{plan.description}</p>
                  </div>
                  {!enrolled ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const created = await enrollInPlan(plan.id, authUser?.id);
                        setPlanProgressMap((prev) => ({ ...prev, [plan.id]: created }));
                        showToast(`Enrolled in ${plan.title}`);
                      }}
                      className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                    >
                      Enroll
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-1 text-warning">
                        <Flame className="h-3.5 w-3.5" /> {prog?.current_streak ?? 0} day streak
                      </span>
                      <span className="text-secondary">{pct}%</span>
                    </div>
                  )}
                </div>

                {enrolled && (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                      <div className="h-full bg-answered transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="space-y-2">
                      {plan.days.map((day) => {
                        const done = prog?.completed_days.includes(day.day) ?? false;
                        return (
                          <div
                            key={day.day}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                              done ? 'border-answered/40 bg-answered/10' : 'border-border bg-canvas'
                            }`}
                          >
                            <div className="space-y-0.5">
                              <p className="font-semibold">
                                Day {day.day}: {day.title}
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {day.osis_ranges.map((osis) => (
                                  <button
                                    key={osis}
                                    type="button"
                                    onClick={() => {
                                      const parsed = parseOsisRange(osis);
                                      if (parsed) jumpTo(parsed.start.book, parsed.start.chapter, parsed.start.verse);
                                    }}
                                    className="text-accent underline"
                                  >
                                    {formatOsisDisplay(osis)}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-pressed={done}
                              onClick={async () => {
                                const res = await togglePlanDayComplete({
                                  planId: plan.id,
                                  dayNumber: day.day,
                                  timezone: preferences?.timezone ?? 'UTC',
                                  graceEnabled: graceFreeze,
                                  userId: authUser?.id,
                                });
                                setPlanProgressMap((prev) => ({ ...prev, [plan.id]: res.progress }));
                                if (res.usedGrace) showToast('Streak preserved using 24-hour grace freeze!');
                              }}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                                done
                                  ? 'bg-answered text-white'
                                  : 'border border-border bg-surface text-primary hover:bg-canvas'
                              }`}
                            >
                              <CalendarCheck className="h-3.5 w-3.5" />
                              {done ? 'Done' : 'Complete'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
