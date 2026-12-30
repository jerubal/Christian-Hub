import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock, Search, X } from 'lucide-react';
import { searchMediaCatalog, type MediaSearchFilters } from '@christian-hub/shared';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaError, MediaSkeleton } from '../components/MediaStates';
import { TrackRow } from '../components/TrackRow';
import {
  clearRecentSearches,
  getRecentSearches,
  pushRecentSearch,
} from '../data/media-repository';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

const TOPIC_COLORS = [
  'bg-sky-600/25 border-sky-400/40',
  'bg-emerald-600/25 border-emerald-400/40',
  'bg-amber-600/25 border-amber-400/40',
  'bg-indigo-600/25 border-indigo-400/40',
  'bg-rose-600/25 border-rose-400/40',
  'bg-teal-600/25 border-teal-400/40',
  'bg-purple-600/25 border-purple-400/40',
  'bg-cyan-600/25 border-cyan-400/40',
];

export function MediaSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const ws = useMediaWorkspace();
  const { playQueue } = useMediaFocus();

  const [rawQuery, setRawQuery] = useState(searchParams.get('q') ?? '');
  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery);
  const [typeFilter, setTypeFilter] = useState<NonNullable<MediaSearchFilters['type']>>(
    (searchParams.get('type') as MediaSearchFilters['type']) ?? 'all'
  );
  const [topicFilter, setTopicFilter] = useState(searchParams.get('topic') ?? 'all');
  const [creatorFilter, setCreatorFilter] = useState('');
  const [langFilter, setLangFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState<NonNullable<MediaSearchFilters['duration']>>('all');
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [recents, setRecents] = useState<string[]>(() => getRecentSearches());

  // 300ms debounce (MED-SRC-02)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawQuery);
      if (rawQuery.trim().length >= 2) {
        setRecents(pushRecentSearch(rawQuery));
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  const downloadedSet = useMemo(() => new Set(ws.downloadedIds), [ws.downloadedIds]);

  const results = useMemo(
    () =>
      searchMediaCatalog(
        {
          tracks: ws.catalog.tracks,
          creators: ws.catalog.creators,
          series: ws.catalog.series,
          playlists: [...ws.catalog.curatedPlaylists, ...ws.personalPlaylists],
        },
        {
          query: debouncedQuery,
          type: typeFilter,
          creatorId: creatorFilter || undefined,
          language: langFilter,
          topic: topicFilter,
          duration: durationFilter,
          downloadedOnly,
          downloadedIds: downloadedSet,
        }
      ),
    [
      ws.catalog,
      ws.personalPlaylists,
      debouncedQuery,
      typeFilter,
      creatorFilter,
      langFilter,
      topicFilter,
      durationFilter,
      downloadedOnly,
      downloadedSet,
    ]
  );

  const hasActiveFilter =
    debouncedQuery.trim().length > 0 ||
    typeFilter !== 'all' ||
    topicFilter !== 'all' ||
    Boolean(creatorFilter) ||
    langFilter !== 'all' ||
    durationFilter !== 'all' ||
    downloadedOnly;

  const noResults =
    hasActiveFilter &&
    results.tracks.length === 0 &&
    results.creators.length === 0 &&
    results.series.length === 0 &&
    results.playlists.length === 0;

  return (
    <MediaShell>
      {ws.loading && <MediaSkeleton />}
      {!ws.loading && ws.error && <MediaError message={ws.error} onRetry={() => void ws.reload()} />}

      {!ws.loading && !ws.error && (
        <div className="space-y-5">
          {/* Search Bar supporting English, Amharic/Ge'ez & Bible references (MED-SRC-05, 07) */}
          <label className="relative block">
            <Search className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-secondary" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={rawQuery}
              onChange={(e) => setRawQuery(e.target.value)}
              placeholder='Search tracks, speakers, topics, or Bible refs (e.g. "John 3", "prayer", "ሰላም")…'
              className="min-h-[48px] w-full rounded-full border border-border bg-surface pl-11 pr-10 text-sm text-primary placeholder:text-secondary/70"
            />
            {rawQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setRawQuery('');
                  setDebouncedQuery('');
                }}
                className="absolute right-3 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-secondary hover:bg-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>

          {/* Filters (MED-SRC-03) */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              className="min-h-[38px] rounded-full border border-border bg-surface px-3 font-medium"
            >
              <option value="all">All types</option>
              <option value="sermon">Sermons &amp; Prayers</option>
              <option value="worship">Worship</option>
              <option value="series">Series</option>
              <option value="playlist">Playlists</option>
              <option value="creator">Creators</option>
            </select>
            <select
              aria-label="Filter by topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="min-h-[38px] rounded-full border border-border bg-surface px-3 font-medium"
            >
              <option value="all">Any topic</option>
              {ws.catalog.topics.map((tp) => (
                <option key={tp.id} value={tp.name}>
                  {tp.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by creator"
              value={creatorFilter}
              onChange={(e) => setCreatorFilter(e.target.value)}
              className="min-h-[38px] rounded-full border border-border bg-surface px-3 font-medium"
            >
              <option value="">Any creator</option>
              {ws.catalog.creators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by language"
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="min-h-[38px] rounded-full border border-border bg-surface px-3 font-medium"
            >
              <option value="all">Any language</option>
              <option value="en">English</option>
              <option value="am">አማርኛ (Amharic)</option>
            </select>
            <select
              aria-label="Filter by duration"
              value={durationFilter}
              onChange={(e) => setDurationFilter(e.target.value as typeof durationFilter)}
              className="min-h-[38px] rounded-full border border-border bg-surface px-3 font-medium"
            >
              <option value="all">Any duration</option>
              <option value="short">Under 10 min</option>
              <option value="medium">10–20 min</option>
              <option value="long">20+ min</option>
            </select>
            <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 font-medium">
              <input
                type="checkbox"
                checked={downloadedOnly}
                onChange={(e) => setDownloadedOnly(e.target.checked)}
                className="accent-accent"
              />
              Downloaded only
            </label>
          </div>

          {/* Recent searches (MED-SRC-06) */}
          {!hasActiveFilter && recents.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-secondary">
                  <Clock className="h-3.5 w-3.5" /> Recent searches
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecents([]);
                  }}
                  className="font-semibold text-accent hover:underline"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recents.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setRawQuery(term);
                      setDebouncedQuery(term);
                    }}
                    className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium hover:border-accent"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Topic Browse Tiles (MED-SRC-04) */}
          {!hasActiveFilter && (
            <section className="space-y-3">
              <h3 className="text-lg font-bold tracking-tight text-primary">Browse topics</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {ws.catalog.topics.map((tp, idx) => (
                  <button
                    key={tp.id}
                    type="button"
                    onClick={() => {
                      setTopicFilter(tp.name);
                      setSearchParams({ topic: tp.name }, { replace: true });
                    }}
                    className={`flex min-h-[88px] flex-col items-start justify-between rounded-2xl border p-4 text-left transition-transform hover:scale-[1.01] ${
                      TOPIC_COLORS[idx % TOPIC_COLORS.length]
                    }`}
                  >
                    <span className="text-base font-bold text-primary">{tp.name}</span>
                    <span className="line-clamp-2 text-[11px] text-secondary">{tp.description}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Empty state */}
          {noResults && (
            <MediaEmpty
              title="No matching audio found"
              description="Try a simpler keyword, a Bible reference like “John 3”, or clear your active filters."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setRawQuery('');
                    setDebouncedQuery('');
                    setTypeFilter('all');
                    setTopicFilter('all');
                    setCreatorFilter('');
                    setLangFilter('all');
                    setDurationFilter('all');
                    setDownloadedOnly(false);
                  }}
                  className="min-h-[40px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
                >
                  Clear filters
                </button>
              }
            />
          )}

          {/* Grouped Results + Top Result (MED-SRC-01) */}
          {hasActiveFilter && !noResults && (
            <div className="space-y-6">
              {results.topResult && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                    Top result
                  </h3>
                  {results.topResult.kind === 'track' && (
                    <TrackRow
                      track={results.topResult.item}
                      isLiked={ws.likedIds.includes(results.topResult.item.id)}
                      isDownloaded={ws.downloadedIds.includes(results.topResult.item.id)}
                      onPlay={() =>
                        playQueue([results.topResult!.item as typeof ws.catalog.tracks[number]], 0)
                      }
                      onToggleLike={() => void ws.handleToggleLike(results.topResult!.item as typeof ws.catalog.tracks[number])}
                      onAddToPlaylist={() => ws.setPlaylistTarget(results.topResult!.item as typeof ws.catalog.tracks[number])}
                      onToggleDownload={() => void ws.handleToggleDownload(results.topResult!.item as typeof ws.catalog.tracks[number])}
                      onShare={() => void ws.handleShareTrack(results.topResult!.item as typeof ws.catalog.tracks[number])}
                      onReport={() =>
                        ws.setReportTarget({
                          type: 'audio_track',
                          id: results.topResult!.item.id,
                          title: (results.topResult!.item as typeof ws.catalog.tracks[number]).title,
                        })
                      }
                    />
                  )}
                  {results.topResult.kind === 'creator' && (
                    <Link
                      to={`/media/creator/${encodeURIComponent(results.topResult.item.id)}`}
                      className="block rounded-2xl border border-accent/50 bg-surface p-4"
                    >
                      <p className="text-base font-bold text-primary">{results.topResult.item.name}</p>
                      <p className="text-xs text-secondary">{results.topResult.item.ministry}</p>
                    </Link>
                  )}
                  {results.topResult.kind === 'series' && (
                    <Link
                      to={`/media/series/${encodeURIComponent(results.topResult.item.id)}`}
                      className="block rounded-2xl border border-accent/50 bg-surface p-4"
                    >
                      <p className="text-base font-bold text-primary">{results.topResult.item.title}</p>
                      <p className="text-xs text-secondary">{results.topResult.item.description}</p>
                    </Link>
                  )}
                  {results.topResult.kind === 'playlist' && (
                    <Link
                      to={`/media/playlist/${encodeURIComponent(results.topResult.item.id)}`}
                      className="block rounded-2xl border border-accent/50 bg-surface p-4"
                    >
                      <p className="text-base font-bold text-primary">{results.topResult.item.title}</p>
                      <p className="text-xs text-secondary">{results.topResult.item.description}</p>
                    </Link>
                  )}
                </section>
              )}

              {results.tracks.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-sm font-bold text-primary">
                    Tracks ({results.tracks.length})
                  </h3>
                  <div className="space-y-2">
                    {results.tracks.map((tr, i) => (
                      <TrackRow
                        key={tr.id}
                        track={tr}
                        isLiked={ws.likedIds.includes(tr.id)}
                        isDownloaded={ws.downloadedIds.includes(tr.id)}
                        onPlay={() =>
                          playQueue(results.tracks, i, null, { contextLabel: 'Search results' })
                        }
                        onToggleLike={() => void ws.handleToggleLike(tr)}
                        onAddToPlaylist={() => ws.setPlaylistTarget(tr)}
                        onToggleDownload={() => void ws.handleToggleDownload(tr)}
                        onShare={() => void ws.handleShareTrack(tr)}
                        onReport={() => ws.setReportTarget({ type: 'audio_track', id: tr.id, title: tr.title })}
                      />
                    ))}
                  </div>
                </section>
              )}

              {results.series.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-primary">Series</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {results.series.map((s) => (
                      <Link
                        key={s.id}
                        to={`/media/series/${encodeURIComponent(s.id)}`}
                        className="rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                      >
                        <p className="font-semibold text-primary">{s.title}</p>
                        <p className="text-xs text-secondary">{s.track_ids.length} parts</p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {results.playlists.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-primary">Playlists</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {results.playlists.map((p) => (
                      <Link
                        key={p.id}
                        to={`/media/playlist/${encodeURIComponent(p.id)}`}
                        className="rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                      >
                        <p className="font-semibold text-primary">{p.title}</p>
                        <p className="text-xs text-secondary">{p.track_ids.length} tracks</p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {results.creators.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-bold text-primary">Creators</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {results.creators.map((c) => (
                      <Link
                        key={c.id}
                        to={`/media/creator/${encodeURIComponent(c.id)}`}
                        className="rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                      >
                        <p className="font-semibold text-primary">{c.name}</p>
                        <p className="text-xs text-secondary">{c.ministry}</p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {ws.playlistTarget && (
        <AddToPlaylistModal
          track={ws.playlistTarget}
          playlists={ws.personalPlaylists}
          onClose={() => ws.setPlaylistTarget(null)}
          onAdd={(pl) => void ws.handleAddTrackToPlaylist(pl, ws.playlistTarget!)}
          onCreateAndAdd={(title) => void ws.handleCreatePlaylist(title, '', ws.playlistTarget!)}
        />
      )}

      {ws.reportTarget && (
        <ReportContentModal
          title={ws.reportTarget.title}
          onClose={() => ws.setReportTarget(null)}
          onSubmit={(r, n) => void ws.handleSubmitReport(r, n)}
        />
      )}
    </MediaShell>
  );
}
