import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Download,
  Pencil,
  Play,
  Share2,
  Shuffle,
  Trash2,
} from 'lucide-react';
import {
  computeTotalDurationSec,
  formatTotalDuration,
  reorderById,
} from '@christian-hub/shared';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { downloadTrackOffline, removeCollectionOfflineAudio } from '../../../lib/offline-audio';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaSkeleton } from '../components/MediaStates';
import { TrackRow } from '../components/TrackRow';
import { readLocalProgressMap } from '../data/media-repository';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

export function MediaCollectionPage({ kind }: { kind: 'playlist' | 'series' }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const ws = useMediaWorkspace();
  const { playQueue } = useMediaFocus();

  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [dlProgress, setDlProgress] = useState<{ done: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const trackById = useMemo(
    () => new Map(ws.catalog.tracks.map((t) => [t.id, t])),
    [ws.catalog.tracks]
  );

  const playlist =
    kind === 'playlist'
      ? [...ws.personalPlaylists, ...ws.catalog.curatedPlaylists].find((p) => p.id === id) ?? null
      : null;
  const series = kind === 'series' ? ws.catalog.series.find((s) => s.id === id) ?? null : null;

  const progressMap = readLocalProgressMap();
  const itemIds = playlist?.track_ids ?? series?.track_ids ?? [];
  const tracks = itemIds
    .map((tid) => trackById.get(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const totalDur = computeTotalDurationSec(tracks);
  const isPersonal = Boolean(playlist && !playlist.is_curated);
  const isSaved =
    kind === 'playlist'
      ? Boolean(playlist && ws.savedPlaylistIds.includes(playlist.id))
      : Boolean(series && ws.savedSeriesIds.includes(series.id));
  const allDownloaded =
    tracks.length > 0 && tracks.every((t) => ws.downloadedIds.includes(t.id));

  // Series resume next unfinished part (MED-DET-06)
  const nextUnfinishedIdx = useMemo(() => {
    const idx = tracks.findIndex((t) => !progressMap[t.id]?.completed);
    return idx >= 0 ? idx : 0;
  }, [tracks, progressMap]);
  const hasSeriesProgress =
    kind === 'series' &&
    tracks.some((t) => Boolean(progressMap[t.id]?.completed) || (progressMap[t.id]?.position_sec ?? 0) > 0);

  if (ws.loading) return <MediaShell><MediaSkeleton /></MediaShell>;
  if (!playlist && !series) {
    return (
      <MediaShell>
        <MediaEmpty
          title="Collection not found"
          description="This playlist or series may have been removed."
          action={
            <Link to="/media" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
              Back to Listen
            </Link>
          }
        />
      </MediaShell>
    );
  }

  const title = playlist?.title ?? series!.title;
  const description = playlist?.description ?? series!.description;
  const artwork = playlist?.artwork_url ?? series?.cover_url ?? tracks[0]?.artwork_url ?? '/artwork/evening-reflection.jpg';

  const handleDownloadCollection = async () => {
    if (allDownloaded) {
      await removeCollectionOfflineAudio(tracks.map((t) => t.id));
      await ws.refreshLocalMeta();
      ws.showToast('Removed offline collection downloads');
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const pending = tracks.filter((t) => !ws.downloadedIds.includes(t.id));
    setDlProgress({ done: 0, total: pending.length });
    for (let i = 0; i < pending.length; i += 1) {
      if (ctrl.signal.aborted) break;
      await downloadTrackOffline(pending[i]!, { signal: ctrl.signal });
      setDlProgress({ done: i + 1, total: pending.length });
    }
    abortRef.current = null;
    setDlProgress(null);
    await ws.refreshLocalMeta();
    ws.showToast(ctrl.signal.aborted ? 'Download cancelled' : 'Collection downloaded for offline listening');
  };

  return (
    <MediaShell>
      <div className="space-y-6">
        <Link to="/media" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Listen
        </Link>

        {/* Collection Header — strictly ONE primary Play button (SRS §6) */}
        <section className="grid gap-5 rounded-3xl border border-border bg-surface p-5 sm:grid-cols-[180px,1fr] sm:items-center">
          <img src={artwork} alt={`${title} cover`} className="aspect-square w-full rounded-2xl object-cover sm:w-[180px]" />
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
              {kind === 'series' ? 'Series' : playlist?.is_curated ? 'Curated Playlist' : 'Personal Playlist'}
            </p>
            <h3 className="text-2xl font-bold tracking-tight text-primary">{title}</h3>
            {description && <p className="text-sm text-secondary">{description}</p>}
            <p className="text-xs text-secondary tabular-nums">
              {tracks.length} track{tracks.length === 1 ? '' : 's'} · {formatTotalDuration(totalDur)}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() =>
                  playQueue(tracks, kind === 'series' ? nextUnfinishedIdx : 0, null, {
                    contextLabel: title,
                  })
                }
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink disabled:opacity-40"
              >
                <Play className="h-4 w-4 fill-current" />
                {hasSeriesProgress ? `Resume Part ${nextUnfinishedIdx + 1}` : 'Play'}
              </button>
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => playQueue(tracks, 0, null, { contextLabel: title, shuffle: true })}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                <Shuffle className="h-4 w-4" /> Shuffle
              </button>
              {!isPersonal && (
                <button
                  type="button"
                  aria-pressed={isSaved}
                  onClick={() => void ws.handleToggleSaveCollection(kind, id!)}
                  className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold ${
                    isSaved ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-elevated text-primary'
                  }`}
                >
                  <Bookmark className="h-4 w-4" /> {isSaved ? 'Saved' : 'Save'}
                </button>
              )}
              {dlProgress ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-warning px-4 text-xs font-semibold text-warning"
                >
                  Cancel ({dlProgress.done}/{dlProgress.total})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDownloadCollection()}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
                >
                  <Download className="h-4 w-4" /> {allDownloaded ? 'Remove Offline' : 'Download All'}
                </button>
              )}
              <button
                type="button"
                aria-label="Copy link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(window.location.href);
                    ws.showToast('Collection link copied');
                  } catch {
                    ws.showToast('Copy unavailable');
                  }
                }}
                className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-border bg-elevated text-primary hover:border-accent"
              >
                <Share2 className="h-4 w-4" />
              </button>
              {isPersonal && playlist && (
                <>
                  <button
                    type="button"
                    aria-label="Rename playlist"
                    onClick={() => {
                      setEditTitle(playlist.title);
                      setEditDesc(playlist.description);
                      setEditingMeta((v) => !v);
                    }}
                    className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-border bg-elevated text-primary hover:border-accent"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete playlist"
                    onClick={async () => {
                      await ws.handleDeletePlaylistWithUndo(playlist);
                      navigate('/media/library', { state: { deletedPlaylist: playlist } });
                    }}
                    className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-danger/40 text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Rename & Edit description form (BUG-08!) */}
        {editingMeta && isPersonal && playlist && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editTitle.trim()) return;
              await ws.handleSavePlaylist({
                ...playlist,
                title: editTitle.trim(),
                description: editDesc.trim(),
              });
              setEditingMeta(false);
              ws.showToast('Playlist details updated');
            }}
            className="space-y-3 rounded-2xl border border-accent/40 bg-surface p-4"
          >
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={120}
              placeholder="Playlist title"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-semibold"
            />
            <textarea
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              rows={2}
              placeholder="Description (optional)"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button type="submit" className="min-h-[38px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
                Save changes
              </button>
              <button type="button" onClick={() => setEditingMeta(false)} className="min-h-[38px] rounded-full border border-border px-4 text-xs">
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Ordered Track List with ID-based reorder (BUG-04!) */}
        {tracks.length === 0 ? (
          <MediaEmpty
            title="No tracks in this collection yet"
            description="Browse Search or Listen Home and tap Add to playlist on any track."
          />
        ) : (
          <div className="space-y-2">
            {tracks.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                indexLabel={i + 1}
                isLiked={ws.likedIds.includes(tr.id)}
                isDownloaded={ws.downloadedIds.includes(tr.id)}
                isCompleted={Boolean(progressMap[tr.id]?.completed)}
                onPlay={() => playQueue(tracks, i, null, { contextLabel: title })}
                onToggleLike={() => void ws.handleToggleLike(tr)}
                onAddToPlaylist={() => ws.setPlaylistTarget(tr)}
                onToggleDownload={() => void ws.handleToggleDownload(tr)}
                onShare={() => void ws.handleShareTrack(tr)}
                onReport={() => ws.setReportTarget({ type: 'audio_track', id: tr.id, title: tr.title })}
                onMoveUp={
                  isPersonal && playlist && i > 0
                    ? () =>
                        void ws.handleSavePlaylist({
                          ...playlist,
                          track_ids: reorderById(playlist.track_ids, tr.id, 'up'),
                        })
                    : undefined
                }
                onMoveDown={
                  isPersonal && playlist && i < tracks.length - 1
                    ? () =>
                        void ws.handleSavePlaylist({
                          ...playlist,
                          track_ids: reorderById(playlist.track_ids, tr.id, 'down'),
                        })
                    : undefined
                }
                onRemoveFromPlaylist={
                  isPersonal && playlist
                    ? () =>
                        void ws.handleSavePlaylist({
                          ...playlist,
                          track_ids: playlist.track_ids.filter((tid) => tid !== tr.id),
                        })
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      {ws.playlistTarget && (
        <AddToPlaylistModal
          track={ws.playlistTarget}
          playlists={ws.personalPlaylists}
          onClose={() => ws.setPlaylistTarget(null)}
          onAdd={(pl) => void ws.handleAddTrackToPlaylist(pl, ws.playlistTarget!)}
          onCreateAndAdd={(t) => void ws.handleCreatePlaylist(t, '', ws.playlistTarget!)}
        />
      )}

      {ws.reportTarget && (
        <ReportContentModal
          title={ws.reportTarget.title}
          onClose={() => ws.setReportTarget(null)}
          onSubmit={(r, n) => void ws.handleSubmitReport(r, n)}
        />
      )}

      {ws.toast && (
        <div role="status" className="fixed bottom-44 right-4 z-[60] flex items-center gap-3 rounded-full border border-border bg-elevated px-4 py-2 text-xs shadow-xl lg:bottom-28">
          <span>{ws.toast.message}</span>
          {ws.toast.undo && (
            <button type="button" onClick={ws.toast.undo} className="font-bold text-accent underline">
              Undo
            </button>
          )}
        </div>
      )}
    </MediaShell>
  );
}
