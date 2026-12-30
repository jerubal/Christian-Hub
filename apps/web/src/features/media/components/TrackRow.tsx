import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Flag,
  Headphones,
  Heart,
  ListEnd,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Share2,
  SkipForward,
  Trash2,
  User,
  BookMarked,
} from 'lucide-react';
import { formatTimestamp, type AudioTrackSummary } from '@christian-hub/shared';
import { useMediaFocus } from '../../../context/MediaFocusContext';

export interface TrackRowProps {
  track: AudioTrackSummary;
  indexLabel?: number;
  isLiked: boolean;
  isDownloaded: boolean;
  isCompleted?: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
  onToggleDownload: () => void;
  onReport: () => void;
  onShare: () => void;
  /** Optional reorder/remove controls for playlist detail (BUG-04 ID-based) */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export function TrackRow({
  track,
  indexLabel,
  isLiked,
  isDownloaded,
  isCompleted,
  onPlay,
  onToggleLike,
  onAddToPlaylist,
  onToggleDownload,
  onReport,
  onShare,
  onMoveUp,
  onMoveDown,
  onRemoveFromPlaylist,
}: TrackRowProps) {
  const { currentTrack, playbackStatus, toggleHostedPlayback, playNextInQueue, enqueueTrack } =
    useMediaFocus();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuUp, setMenuUp] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const isCurrent = currentTrack?.id === track.id;
  const isPlaying = isCurrent && playbackStatus === 'playing';
  const isBuffering = isCurrent && (playbackStatus === 'buffering' || playbackStatus === 'loading');

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 transition-colors ${
        isCurrent ? 'border-accent/60 bg-accent/10' : 'border-border bg-surface hover:bg-elevated/60'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {/* Real-state Play / Pause / Buffering button (MED-PLY-04, 44x44 touch target) */}
        <button
          type="button"
          onClick={() => (isCurrent ? toggleHostedPlayback() : onPlay())}
          aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className="group relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-elevated text-accent"
        >
          {track.artwork_url && !isPlaying && !isBuffering ? (
            <>
              <img src={track.artwork_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                <Play className="h-4 w-4 fill-white text-white" />
              </span>
            </>
          ) : isBuffering ? (
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-accent text-accent" />
          ) : indexLabel !== undefined ? (
            <span className="text-xs font-semibold tabular-nums text-secondary">{indexLabel}</span>
          ) : (
            <Headphones className="h-4 w-4" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <Link
            to={`/media/track/${encodeURIComponent(track.id)}`}
            className={`block truncate text-sm font-semibold hover:underline ${
              isCurrent ? 'text-accent' : 'text-primary'
            }`}
          >
            {track.title}
          </Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-secondary">
            <span className="truncate">{track.speaker_or_artist}</span>
            {isDownloaded && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-answered">
                <CheckCircle2 className="h-3 w-3" /> Offline
              </span>
            )}
            {isCompleted && (
              <span className="text-[10px] font-semibold text-accent">Played</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <span className="hidden pr-1 text-xs text-secondary tabular-nums sm:inline">
          {formatTimestamp(track.duration_sec)}
        </span>

        {onMoveUp && (
          <button
            type="button"
            aria-label={`Move ${track.title} up`}
            onClick={onMoveUp}
            className="flex h-9 w-9 items-center justify-center rounded-full text-secondary hover:bg-canvas hover:text-primary"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            aria-label={`Move ${track.title} down`}
            onClick={onMoveDown}
            className="flex h-9 w-9 items-center justify-center rounded-full text-secondary hover:bg-canvas hover:text-primary"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
          aria-pressed={isLiked}
          onClick={onToggleLike}
          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-canvas ${
            isLiked ? 'text-accent' : 'text-secondary hover:text-primary'
          }`}
        >
          <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
        </button>

        {/* Full 9-item overflow menu (MED-DET-03) */}
        <div className="relative">
          <button
            ref={menuBtnRef}
            type="button"
            aria-label={`More actions for ${track.title}`}
            aria-expanded={menuOpen}
            onClick={() => {
              const rect = menuBtnRef.current?.getBoundingClientRect();
              setMenuUp(Boolean(rect && window.innerHeight - rect.bottom < 390));
              setMenuOpen((v) => !v);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-canvas hover:text-primary"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className={`absolute right-0 z-40 min-w-[200px] rounded-2xl border border-border bg-surface p-1.5 text-xs shadow-xl ${
                menuUp ? 'bottom-12' : 'top-11'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  playNextInQueue(track);
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <SkipForward className="h-3.5 w-3.5 text-accent" /> Play next
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  enqueueTrack(track);
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <ListEnd className="h-3.5 w-3.5 text-accent" /> Add to queue
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleLike();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-accent text-accent' : ''}`} />
                {isLiked ? 'Remove from Liked' : 'Like'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onAddToPlaylist();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <ListPlus className="h-3.5 w-3.5" /> Add to playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleDownload();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <Download className="h-3.5 w-3.5" />
                {isDownloaded ? 'Remove download' : 'Download offline'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onShare();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-primary hover:bg-elevated"
              >
                <Share2 className="h-3.5 w-3.5" /> Share at timestamp
              </button>
              {track.creator_id && (
                <Link
                  to={`/media/creator/${encodeURIComponent(track.creator_id)}`}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-primary hover:bg-elevated"
                >
                  <User className="h-3.5 w-3.5" /> Go to creator
                </Link>
              )}
              {track.series_id && (
                <Link
                  to={`/media/series/${encodeURIComponent(track.series_id)}`}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-primary hover:bg-elevated"
                >
                  <BookMarked className="h-3.5 w-3.5" /> Go to series
                </Link>
              )}
              {onRemoveFromPlaylist && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRemoveFromPlaylist();
                  }}
                  className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-danger hover:bg-danger/10"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove from playlist
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onReport();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-warning hover:bg-elevated"
              >
                <Flag className="h-3.5 w-3.5" /> Report content
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
