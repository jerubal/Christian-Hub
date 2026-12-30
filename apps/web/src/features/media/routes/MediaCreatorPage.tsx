import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Play } from 'lucide-react';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaCard, Shelf } from '../components/Shelf';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaSkeleton } from '../components/MediaStates';
import { TrackRow } from '../components/TrackRow';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

export function MediaCreatorPage() {
  const { id } = useParams<{ id: string }>();
  const ws = useMediaWorkspace();
  const { playQueue } = useMediaFocus();

  const creator = useMemo(
    () => ws.catalog.creators.find((c) => c.id === id) ?? null,
    [ws.catalog.creators, id]
  );

  const creatorTracks = useMemo(
    () => ws.catalog.tracks.filter((t) => t.creator_id === id),
    [ws.catalog.tracks, id]
  );

  const creatorSeries = useMemo(
    () => ws.catalog.series.filter((s) => s.creator_id === id),
    [ws.catalog.series, id]
  );

  if (ws.loading) return <MediaShell><MediaSkeleton /></MediaShell>;
  if (!creator) {
    return (
      <MediaShell>
        <MediaEmpty
          title="Creator not found"
          description="This creator page could not be found."
          action={
            <Link to="/media" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
              Back to Listen
            </Link>
          }
        />
      </MediaShell>
    );
  }

  const isFollowing = ws.followedCreatorIds.includes(creator.id);

  return (
    <MediaShell>
      <div className="space-y-6">
        <Link to="/media" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Listen
        </Link>

        <section className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6 sm:flex-row sm:items-center">
          <img
            src={creator.image_url || '/artwork/evening-reflection.jpg'}
            alt={creator.name}
            className="h-32 w-32 shrink-0 rounded-full border border-border object-cover"
          />
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
              {creator.ministry}
            </p>
            <h3 className="text-3xl font-bold tracking-tight text-primary">{creator.name}</h3>
            <p className="max-w-2xl text-sm leading-relaxed text-secondary">{creator.bio}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={creatorTracks.length === 0}
                onClick={() => playQueue(creatorTracks, 0, null, { contextLabel: creator.name })}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink"
              >
                <Play className="h-4 w-4 fill-current" /> Play
              </button>
              <button
                type="button"
                aria-pressed={isFollowing}
                onClick={() => void ws.handleToggleFollow(creator.id, creator.name)}
                className={`min-h-[44px] rounded-full border px-5 text-sm font-semibold ${
                  isFollowing ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-elevated text-primary'
                }`}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>
          </div>
        </section>

        {creatorSeries.length > 0 && (
          <Shelf title="Series">
            {creatorSeries.map((s) => (
              <MediaCard
                key={s.id}
                to={`/media/series/${encodeURIComponent(s.id)}`}
                title={s.title}
                subtitle={`${s.track_ids.length} parts`}
                artworkUrl={s.cover_url || '/artwork/evening-reflection.jpg'}
                badge="Series"
              />
            ))}
          </Shelf>
        )}

        <section className="space-y-2.5">
          <h4 className="text-lg font-bold tracking-tight text-primary">
            All Tracks ({creatorTracks.length})
          </h4>
          {creatorTracks.map((tr, i) => (
            <TrackRow
              key={tr.id}
              track={tr}
              indexLabel={i + 1}
              isLiked={ws.likedIds.includes(tr.id)}
              isDownloaded={ws.downloadedIds.includes(tr.id)}
              onPlay={() => playQueue(creatorTracks, i, null, { contextLabel: creator.name })}
              onToggleLike={() => void ws.handleToggleLike(tr)}
              onAddToPlaylist={() => ws.setPlaylistTarget(tr)}
              onToggleDownload={() => void ws.handleToggleDownload(tr)}
              onShare={() => void ws.handleShareTrack(tr)}
              onReport={() => ws.setReportTarget({ type: 'audio_track', id: tr.id, title: tr.title })}
            />
          ))}
        </section>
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
    </MediaShell>
  );
}
