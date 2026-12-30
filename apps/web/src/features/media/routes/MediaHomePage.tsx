import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Headphones, Play } from 'lucide-react';
import {
  formatTimeRemaining,
  formatTimestamp,
  getTimeOfDayGreeting,
  pickDailyVerseOsis,
} from '@christian-hub/shared';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaCard, Shelf } from '../components/Shelf';
import { MediaError, MediaSkeleton } from '../components/MediaStates';
import { MediaShell } from '../components/MediaShell';
import { readLocalProgressMap, getListeningHistory } from '../data/media-repository';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

export function MediaHomePage() {
  const { playQueue } = useMediaFocus();
  const ws = useMediaWorkspace();
  const { catalog, loading, error, reload } = ws;

  const greeting = getTimeOfDayGreeting();
  const progressMap = useMemo(() => readLocalProgressMap(), [catalog.tracks.length]);
  const history = useMemo(() => getListeningHistory(), [catalog.tracks.length]);
  const dailyOsis = useMemo(() => pickDailyVerseOsis(), []);

  // Up to 6 recently used shortcuts (MED-HOM-01)
  const shortcutTracks = useMemo(() => {
    const byId = new Map(catalog.tracks.map((t) => [t.id, t]));
    const recent = history.map((h) => byId.get(h.track_id)).filter((t): t is NonNullable<typeof t> => Boolean(t));
    const fallback = catalog.tracks.slice(0, 6);
    const seen = new Set<string>();
    const out = [];
    for (const tr of [...recent, ...fallback]) {
      if (seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
      if (out.length === 6) break;
    }
    return out;
  }, [catalog.tracks, history]);

  // Continue Listening: ONLY unfinished tracks with real saved progress (MED-HOM-02)
  const continueItems = useMemo(() => {
    return catalog.tracks
      .map((track) => {
        const prog = progressMap[track.id];
        if (!prog || prog.completed || prog.position_sec < 5) return null;
        return { track, pos: prog.position_sec };
      })
      .filter((x): x is { track: (typeof catalog.tracks)[number]; pos: number } => Boolean(x))
      .slice(0, 6);
  }, [catalog.tracks, progressMap]);

  const worshipTracks = useMemo(
    () => catalog.tracks.filter((t) => t.category === 'worship'),
    [catalog.tracks]
  );

  // Verse of the Day linked audio (MED-HOM-05)
  const linkedDailyAudio = useMemo(() => {
    const bookPrefix = dailyOsis.split('.')[0] ?? '';
    return (
      catalog.tracks.find((t) =>
        (t.scripture_refs ?? []).some((r) => r.osis_range.startsWith(bookPrefix))
      ) ?? catalog.tracks[0] ?? null
    );
  }, [catalog.tracks, dailyOsis]);

  const newReleases = useMemo(() => catalog.tracks.slice(0, 10), [catalog.tracks]);

  return (
    <MediaShell>
      {loading && <MediaSkeleton />}
      {!loading && error && <MediaError message={error} onRetry={() => void reload()} />}

      {!loading && !error && (
        <div className="space-y-7">
          {/* Greeting + up to 6 quick shortcuts (MED-HOM-01) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-2xl font-bold tracking-tight text-primary">{greeting}</h3>
              {catalog.source === 'builtin' && (
                <span className="text-[11px] text-secondary">
                  Public-domain audio · LibriVox
                </span>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {shortcutTracks.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() =>
                    playQueue(catalog.tracks, catalog.tracks.findIndex((t) => t.id === tr.id), null, {
                      contextLabel: 'All Audio',
                    })
                  }
                  className="group flex min-h-[60px] items-center gap-3 overflow-hidden rounded-2xl border border-border bg-surface pr-3 text-left transition-colors hover:border-accent hover:bg-elevated"
                >
                  <div className="h-[60px] w-[60px] shrink-0 overflow-hidden bg-elevated">
                    {tr.artwork_url ? (
                      <img src={tr.artwork_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Headphones className="m-4 h-5 w-5 text-accent" />
                    )}
                  </div>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">
                    {tr.title}
                  </span>
                  <Play className="h-4 w-4 shrink-0 text-accent opacity-80 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          </section>

          {/* Continue Listening — unfinished tracks w/ progress bar & time left (MED-HOM-02) */}
          {continueItems.length > 0 && (
            <Shelf title="Continue Listening" showAllTo="/media/library">
              {continueItems.map(({ track, pos }) => {
                const pct = Math.min(100, Math.round((pos / Math.max(1, track.duration_sec)) * 100));
                return (
                  <div
                    key={track.id}
                    className="flex w-60 shrink-0 flex-col gap-2.5 rounded-2xl border border-border bg-surface p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={track.artwork_url || '/artwork/evening-reflection.jpg'}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/media/track/${encodeURIComponent(track.id)}`}
                          className="block truncate text-sm font-semibold text-primary hover:underline"
                        >
                          {track.title}
                        </Link>
                        <p className="text-[11px] text-secondary tabular-nums">
                          {formatTimeRemaining(pos, track.duration_sec)}
                        </p>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                    <button
                      type="button"
                      onClick={() => playQueue([track], 0, pos, { contextLabel: track.title })}
                      className="min-h-[38px] w-full rounded-full bg-accent text-xs font-semibold text-accent-ink"
                    >
                      Resume ({formatTimestamp(pos)})
                    </button>
                  </div>
                );
              })}
            </Shelf>
          )}

          {/* Verse of the Day Linked Audio (MED-HOM-05) */}
          {linkedDailyAudio && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border bg-surface p-5">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <img
                  src={linkedDailyAudio.artwork_url || '/artwork/evening-reflection.jpg'}
                  alt=""
                  className="hidden h-16 w-16 shrink-0 rounded-2xl object-cover sm:block"
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                    Audio for today&apos;s verse
                  </p>
                  <Link
                    to={`/media/track/${encodeURIComponent(linkedDailyAudio.id)}`}
                    className="block truncate text-lg font-bold text-primary hover:underline"
                  >
                    {linkedDailyAudio.title}
                  </Link>
                  <p className="truncate text-xs text-secondary">{linkedDailyAudio.speaker_or_artist}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => playQueue([linkedDailyAudio], 0, null, { contextLabel: linkedDailyAudio.title })}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink"
              >
                <Play className="h-4 w-4 fill-current" /> Listen
              </button>
            </section>
          )}

          {/* New Releases (hidden if empty — MED-HOM-03) */}
          {newReleases.length > 0 && (
            <Shelf title="New Releases" showAllTo="/media/search">
              {newReleases.map((tr) => (
                <MediaCard
                  key={tr.id}
                  to={`/media/track/${encodeURIComponent(tr.id)}`}
                  title={tr.title}
                  subtitle={tr.speaker_or_artist}
                  artworkUrl={tr.artwork_url}
                  onPlayClick={() =>
                    playQueue(catalog.tracks, catalog.tracks.findIndex((t) => t.id === tr.id), null, {
                      contextLabel: 'New Releases',
                    })
                  }
                />
              ))}
            </Shelf>
          )}

          {/* Curated Playlists */}
          {catalog.curatedPlaylists.length > 0 && (
            <Shelf title="Curated Playlists" showAllTo="/media/library">
              {catalog.curatedPlaylists.map((pl) => {
                const tracks = pl.track_ids
                  .map((id) => catalog.tracks.find((t) => t.id === id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));
                return (
                  <MediaCard
                    key={pl.id}
                    to={`/media/playlist/${encodeURIComponent(pl.id)}`}
                    title={pl.title}
                    subtitle={`${tracks.length} tracks · ${pl.description}`}
                    artworkUrl={pl.artwork_url || '/artwork/quiet-dawn-worship.jpg'}
                    badge="Playlist"
                    onPlayClick={
                      tracks.length > 0
                        ? () => playQueue(tracks, 0, null, { contextLabel: pl.title })
                        : undefined
                    }
                  />
                );
              })}
            </Shelf>
          )}

          {/* Sermon Series */}
          {catalog.series.length > 0 && (
            <Shelf title="Sermon Series" showAllTo="/media/search?type=series">
              {catalog.series.map((s) => {
                const tracks = s.track_ids
                  .map((id) => catalog.tracks.find((t) => t.id === id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));
                return (
                  <MediaCard
                    key={s.id}
                    to={`/media/series/${encodeURIComponent(s.id)}`}
                    title={s.title}
                    subtitle={`${s.track_ids.length} parts`}
                    artworkUrl={s.cover_url || '/artwork/evening-reflection.jpg'}
                    badge="Series"
                    onPlayClick={
                      tracks.length > 0
                        ? () => playQueue(tracks, 0, null, { contextLabel: s.title })
                        : undefined
                    }
                  />
                );
              })}
            </Shelf>
          )}

          {/* Worship Shelf (hidden if empty — MED-HOM-03) */}
          {worshipTracks.length > 0 && (
            <Shelf title="Worship" showAllTo="/media/search?topic=Worship">
              {worshipTracks.slice(0, 10).map((tr) => (
                <MediaCard
                  key={tr.id}
                  to={`/media/track/${encodeURIComponent(tr.id)}`}
                  title={tr.title}
                  subtitle={tr.speaker_or_artist}
                  artworkUrl={tr.artwork_url}
                  onPlayClick={() =>
                    playQueue(worshipTracks, worshipTracks.findIndex((t) => t.id === tr.id), null, {
                      contextLabel: 'Worship',
                    })
                  }
                />
              ))}
            </Shelf>
          )}

          {/* Creators Shelf */}
          {catalog.creators.length > 0 && (
            <Shelf title="Creators" showAllTo="/media/search?type=creator">
              {catalog.creators.map((c) => (
                <MediaCard
                  key={c.id}
                  to={`/media/creator/${encodeURIComponent(c.id)}`}
                  title={c.name}
                  subtitle={c.ministry}
                  artworkUrl={c.image_url || '/artwork/evening-reflection.jpg'}
                  badge="Creator"
                />
              ))}
            </Shelf>
          )}
        </div>
      )}

      {ws.toast && (
        <div
          role="status"
          className="fixed bottom-44 right-4 z-[60] flex items-center gap-3 rounded-full border border-border bg-elevated px-4 py-2.5 text-xs font-medium text-primary shadow-xl lg:bottom-28"
        >
          <span>{ws.toast.message}</span>
          {ws.toast.undo && (
            <button type="button" onClick={ws.toast.undo} className="font-bold text-accent underline">
              Undo
            </button>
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
