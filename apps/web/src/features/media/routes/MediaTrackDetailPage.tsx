import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Download,
  Flag,
  Heart,
  NotebookPen,
  Pause,
  Play,
  Share2,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatTimestamp } from '@christian-hub/shared';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaSkeleton } from '../components/MediaStates';
import {
  addAudioBookmark,
  getAudioBookmarks,
  removeAudioBookmark,
} from '../data/media-repository';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

export function MediaTrackDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const startParam = searchParams.get('t');
  const requestedStart = startParam !== null ? Number(startParam) : null;

  const ws = useMediaWorkspace();
  const {
    currentTrack,
    playbackStatus,
    positionSec,
    playQueue,
    toggleHostedPlayback,
    playNextInQueue,
    enqueueTrack,
  } = useMediaFocus();

  const [bookmarkNote, setBookmarkNote] = useState('');
  const [bookmarks, setBookmarks] = useState(() => (id ? getAudioBookmarks(id) : []));
  // BUG-06 fix: trigger ?t= deep-link auto-load strictly ONCE per visited track/time, never on queue changes!
  const startedVisitKeyRef = useRef<string | null>(null);

  const track = useMemo(
    () => ws.catalog.tracks.find((t) => t.id === id) ?? null,
    [ws.catalog.tracks, id]
  );

  useEffect(() => {
    setBookmarks(id ? getAudioBookmarks(id) : []);
  }, [id]);

  useEffect(() => {
    if (!track || requestedStart === null || !Number.isFinite(requestedStart)) return;
    const visitKey = `${track.id}@${requestedStart}`;
    if (startedVisitKeyRef.current === visitKey) return;
    startedVisitKeyRef.current = visitKey;
    playQueue([track], 0, Math.max(0, requestedStart), { contextLabel: track.title });
  }, [track, requestedStart, playQueue]);

  if (ws.loading) return <MediaShell><MediaSkeleton /></MediaShell>;
  if (!track) {
    return (
      <MediaShell>
        <MediaEmpty
          title="Track not found"
          description="This track may have been removed or unpublished."
          action={
            <Link to="/media" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
              Back to Listen Home
            </Link>
          }
        />
      </MediaShell>
    );
  }

  const isCurrent = currentTrack?.id === track.id;
  const isPlaying = isCurrent && playbackStatus === 'playing';
  const isLiked = ws.likedIds.includes(track.id);
  const isDownloaded = ws.downloadedIds.includes(track.id);
  const creator = ws.catalog.creators.find((c) => c.id === track.creator_id);
  const series = ws.catalog.series.find((s) => s.id === track.series_id);

  const handleSaveMoment = () => {
    const pos = isCurrent ? Math.floor(positionSec) : Math.max(0, Math.floor(requestedStart ?? 0));
    const saved = addAudioBookmark({
      track_id: track.id,
      position_sec: pos,
      note_text: bookmarkNote || `Moment at ${formatTimestamp(pos)}`,
    });
    setBookmarks((prev) => [saved, ...prev]);
    setBookmarkNote('');
    ws.showToast(`Saved moment at ${formatTimestamp(pos)}`);
  };

  return (
    <MediaShell>
      <div className="space-y-6">
        <Link to="/media" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Listen
        </Link>

        {/* Track Hero */}
        <section className="grid gap-5 rounded-3xl border border-border bg-surface p-5 sm:grid-cols-[200px,1fr] sm:items-center">
          <img
            src={track.artwork_url || '/artwork/evening-reflection.jpg'}
            alt={`${track.title} artwork`}
            className="aspect-square w-full rounded-2xl border border-border/60 object-cover sm:w-[200px]"
          />
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
              {track.category} · {(track.language ?? 'en').toUpperCase()}
            </p>
            <h3 className="text-2xl font-bold tracking-tight text-primary">{track.title}</h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-secondary">
              {creator ? (
                <Link to={`/media/creator/${encodeURIComponent(creator.id)}`} className="font-medium text-primary hover:underline">
                  {creator.name}
                </Link>
              ) : (
                <span>{track.speaker_or_artist}</span>
              )}
              {series && (
                <>
                  <span>·</span>
                  <Link to={`/media/series/${encodeURIComponent(series.id)}`} className="hover:text-accent hover:underline">
                    {series.title} {track.series_position ? `(Part ${track.series_position})` : ''}
                  </Link>
                </>
              )}
              <span>·</span>
              <span className="tabular-nums">{formatTimestamp(track.duration_sec)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => (isCurrent ? toggleHostedPlayback() : playQueue([track], 0, requestedStart, { contextLabel: track.title }))}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink"
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                aria-pressed={isLiked}
                onClick={() => void ws.handleToggleLike(track)}
                className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold ${
                  isLiked ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-elevated text-primary'
                }`}
              >
                <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
                {isLiked ? 'Liked' : 'Like'}
              </button>
              <button
                type="button"
                onClick={() => void ws.handleToggleDownload(track)}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                <Download className="h-4 w-4" />
                {isDownloaded
                  ? 'Downloaded'
                  : track.file_size_bytes
                    ? `Download (~${formatBytes(track.file_size_bytes)})`
                    : 'Download'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <button type="button" onClick={() => playNextInQueue(track)} className="text-accent hover:underline">
                Play next
              </button>
              <button type="button" onClick={() => enqueueTrack(track)} className="text-secondary hover:text-primary hover:underline">
                Add to queue
              </button>
              <button type="button" onClick={() => ws.setPlaylistTarget(track)} className="text-secondary hover:text-primary hover:underline">
                Add to playlist
              </button>
              <button type="button" onClick={() => void ws.handleShareTrack(track, isCurrent ? positionSec : 0)} className="inline-flex items-center gap-1 text-secondary hover:text-primary hover:underline">
                <Share2 className="h-3 w-3" /> Share
              </button>
              <button type="button" onClick={() => ws.setReportTarget({ type: 'audio_track', id: track.id, title: track.title })} className="inline-flex items-center gap-1 text-warning hover:underline">
                <Flag className="h-3 w-3" /> Report
              </button>
            </div>
          </div>
        </section>

        {/* Description & Scripture Links (MED-DET-04, MED-STU-01) */}
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5">
          {track.description && <p className="text-sm leading-relaxed text-primary">{track.description}</p>}

          {(track.scripture_refs?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-secondary">
                <BookOpen className="h-3.5 w-3.5 text-accent" /> Linked Scripture (keeps audio playing)
              </h4>
              <div className="flex flex-wrap gap-2">
                {track.scripture_refs!.map((r) => (
                  <Link
                    key={r.osis_range}
                    to={`/bible/WEB/${encodeURIComponent(r.osis_range)}`}
                    className="rounded-full border border-accent/40 bg-accent/10 px-3.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                  >
                    {r.label}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-border pt-3 text-xs text-secondary space-y-1">
            {track.published_at && <p>Published: {track.published_at.slice(0, 10)}</p>}
            {track.license_type && <p>License: {track.license_type.replace('_', ' ')}</p>}
            {track.attribution && <p>Attribution: {track.attribution}</p>}
          </div>
        </section>

        {/* Audio Moments / Bookmarks -> Notebook (MED-STU-03) */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <Bookmark className="h-4 w-4 text-accent" /> Saved Moments
            </h4>
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/notebook?ref=audio&id=${encodeURIComponent(track.id)}&t=${isCurrent ? Math.floor(positionSec) : 0}`
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              <NotebookPen className="h-3.5 w-3.5" /> Open in Notebook
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={bookmarkNote}
              onChange={(e) => setBookmarkNote(e.target.value)}
              placeholder="Write a brief note for this moment…"
              className="min-w-[220px] flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handleSaveMoment}
              className="min-h-[40px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
            >
              Bookmark {isCurrent ? formatTimestamp(positionSec) : '0:00'}
            </button>
          </div>
          {bookmarks.length > 0 && (
            <div className="space-y-1.5">
              {bookmarks.map((bm) => (
                <div key={bm.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() => playQueue([track], 0, bm.position_sec, { contextLabel: track.title })}
                    className="text-left"
                  >
                    <span className="font-semibold text-accent tabular-nums">[{formatTimestamp(bm.position_sec)}]</span>{' '}
                    <span className="text-primary">{bm.note_text}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove bookmark"
                    onClick={() => {
                      removeAudioBookmark(bm.id);
                      setBookmarks((prev) => prev.filter((x) => x.id !== bm.id));
                    }}
                    className="text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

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

      {ws.toast && (
        <div role="status" className="fixed bottom-44 right-4 z-[60] rounded-full border border-border bg-elevated px-4 py-2 text-xs shadow-xl lg:bottom-28">
          {ws.toast.message}
        </div>
      )}
    </MediaShell>
  );
}
