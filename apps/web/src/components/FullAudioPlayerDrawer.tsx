import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronLeft,
  Download,
  Headphones,
  Heart,
  ListMusic,
  Loader2,
  Moon,
  NotebookPen,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  PLAYBACK_SPEEDS,
  SLEEP_TIMER_OPTIONS,
  formatTimestamp,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { useMediaFocus, usePlaybackPosition } from '../context/MediaFocusContext';
import { getLikedTrackIds, toggleLikedTrack } from '../features/media/data/media-repository';
import { useModalA11y } from '../lib/useModalA11y';

export function FullAudioPlayerDrawer() {
  const navigate = useNavigate();
  const { authUser } = useAuth();
  const {
    currentTrack,
    playbackStatus,
    playbackError,
    playbackRate,
    sleepMode,
    sleepRemainingSec,
    userQueue,
    contextQueue,
    contextLabel,
    shuffle,
    repeat,
    expanded,
    setExpanded,
    toggleHostedPlayback,
    retryPlayback,
    previousTrack,
    nextTrack,
    seekTo,
    skipHosted,
    setPlaybackRate,
    setSleepTimer,
    toggleShuffle,
    cycleRepeat,
    jumpToQueueItem,
    moveQueueItemById,
    removeQueueItemById,
    clearUserQueue,
  } = useMediaFocus();
  const positionSec = usePlaybackPosition();

  const [openPanel, setOpenPanel] = useState<'none' | 'speed' | 'sleep' | 'queue'>('none');
  const [liked, setLiked] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(expanded && Boolean(currentTrack), dialogRef, () => setExpanded(false));

  useEffect(() => {
    if (currentTrack) setLiked(getLikedTrackIds().includes(currentTrack.id));
  }, [currentTrack]);

  if (!currentTrack) return null;
  const isPlaying = playbackStatus === 'playing';
  const isBuffering = playbackStatus === 'buffering' || playbackStatus === 'loading';
  const isError = playbackStatus === 'error';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Full audio player"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-canvas text-primary"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Collapse player"
            className="flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-elevated"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <span className="truncate text-sm font-semibold text-primary">Hosted audio</span>
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              navigate(
                `/notebook?ref=audio&id=${encodeURIComponent(currentTrack.id)}&t=${Math.floor(positionSec)}`
              );
            }}
            aria-label="Open notebook with timestamp"
            className="flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-elevated"
          >
            <NotebookPen className="h-5 w-5" />
          </button>
        </div>

        {/* Hero Artwork */}
        <Link
          to={`/media/track/${encodeURIComponent(currentTrack.id)}`}
          onClick={() => setExpanded(false)}
          className="mx-auto block aspect-square w-full max-w-[236px] overflow-hidden rounded-3xl border border-border/60 bg-surface shadow-xl"
        >
          {currentTrack.artwork_url ? (
            <img src={currentTrack.artwork_url} alt={`${currentTrack.title} artwork`} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-elevated text-accent">
              <Headphones className="h-20 w-20" />
            </div>
          )}
        </Link>

        {/* Title, Creator & Like */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              to={`/media/track/${encodeURIComponent(currentTrack.id)}`}
              onClick={() => setExpanded(false)}
              className="block truncate text-2xl font-bold tracking-tight text-primary hover:underline"
            >
              {currentTrack.title}
            </Link>
            <p className="truncate text-sm text-secondary">{currentTrack.speaker_or_artist}</p>
          </div>
          <button
            type="button"
            aria-label={liked ? 'Unlike track' : 'Like track'}
            aria-pressed={liked}
            onClick={async () => {
              const next = await toggleLikedTrack(currentTrack.id, authUser?.id);
              setLiked(next);
            }}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-elevated ${
              liked ? 'text-accent' : 'text-secondary'
            }`}
          >
            <Heart className={`h-5 w-5 ${liked ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Playback error banner with Retry (MED-PLY-05) */}
        {isError && (
          <div role="alert" className="flex items-center justify-between gap-2 rounded-2xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
            <span>{playbackError ?? 'Playback failed.'}</span>
            <button
              type="button"
              onClick={retryPlayback}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-danger/40 px-3 py-1 font-semibold"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}

        {/* Scrubber */}
        <div className="space-y-1.5">
          <input
            type="range"
            aria-label="Playback position"
            min={0}
            max={Math.max(1, currentTrack.duration_sec)}
            step={1}
            value={Math.min(currentTrack.duration_sec, Math.floor(positionSec))}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="chub-scrubber w-full"
          />
          <div className="flex justify-between text-xs font-medium text-secondary tabular-nums">
            <span>{formatTimestamp(positionSec)}</span>
            <span>{formatTimestamp(currentTrack.duration_sec)}</span>
          </div>
        </div>

        {/* Transport + Shuffle/Repeat (MED-PLY-06) */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Toggle shuffle"
            aria-pressed={shuffle}
            onClick={toggleShuffle}
            className={`flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated ${
              shuffle ? 'text-accent' : 'text-secondary'
            }`}
          >
            <Shuffle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={previousTrack}
            aria-label="Previous track"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-elevated hover:text-primary"
          >
            <SkipBack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => skipHosted(-15)}
            aria-label="Skip backward 15 seconds"
            className="relative flex h-12 w-12 items-center justify-center rounded-full text-primary hover:bg-elevated"
          >
            <RotateCcw className="h-7 w-7 stroke-[1.75]" />
            <span className="absolute text-[9px] font-bold tabular-nums">15</span>
          </button>
          <button
            type="button"
            onClick={toggleHostedPlayback}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-[70px] w-[70px] items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            {isBuffering ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-8 w-8 fill-current" />
            ) : (
              <Play className="h-8 w-8 translate-x-0.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => skipHosted(15)}
            aria-label="Skip forward 15 seconds"
            className="relative flex h-12 w-12 items-center justify-center rounded-full text-primary hover:bg-elevated"
          >
            <RotateCw className="h-7 w-7 stroke-[1.75]" />
            <span className="absolute text-[9px] font-bold tabular-nums">15</span>
          </button>
          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-elevated hover:text-primary"
          >
            <SkipForward className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={`Repeat mode: ${repeat}`}
            onClick={cycleRepeat}
            className={`flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated ${
              repeat !== 'off' ? 'text-accent' : 'text-secondary'
            }`}
          >
            {repeat === 'one' ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
          </button>
        </div>

        {/* Speed & Sleep Timer Pill Chips */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-expanded={openPanel === 'speed'}
            onClick={() => setOpenPanel((p) => (p === 'speed' ? 'none' : 'speed'))}
            className={`flex flex-col items-center gap-1 rounded-2xl border px-3 py-2.5 ${
              openPanel === 'speed' ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-surface text-primary hover:bg-elevated'
            }`}
          >
            <span className="rounded-full bg-elevated px-3 py-0.5 text-sm font-semibold tabular-nums">
              {playbackRate}×
            </span>
            <span className="text-xs text-secondary">Speed</span>
          </button>
          <button
            type="button"
            aria-expanded={openPanel === 'sleep'}
            onClick={() => setOpenPanel((p) => (p === 'sleep' ? 'none' : 'sleep'))}
            className={`flex flex-col items-center gap-1 rounded-2xl border px-3 py-2.5 ${
              openPanel === 'sleep' || sleepMode !== 0 ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-surface text-primary hover:bg-elevated'
            }`}
          >
            <span className="flex items-center gap-1 rounded-full bg-elevated px-3 py-0.5 text-sm font-semibold tabular-nums">
              <Moon className="h-4 w-4" />
              {sleepRemainingSec > 0 ? formatTimestamp(sleepRemainingSec) : sleepMode === -1 ? 'End' : ''}
            </span>
            <span className="text-xs text-secondary">Sleep timer</span>
          </button>
        </div>

        {openPanel === 'speed' && (
          <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-border bg-surface p-3">
            {PLAYBACK_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={playbackRate === speed}
                onClick={() => {
                  setPlaybackRate(speed);
                  setOpenPanel('none');
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  playbackRate === speed ? 'bg-accent text-accent-ink' : 'bg-elevated text-primary'
                }`}
              >
                {speed}×
              </button>
            ))}
          </div>
        )}

        {openPanel === 'sleep' && (
          <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-border bg-surface p-3">
            {SLEEP_TIMER_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={sleepMode === opt}
                onClick={() => {
                  setSleepTimer(opt);
                  setOpenPanel('none');
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  sleepMode === opt ? 'bg-accent text-accent-ink' : 'bg-elevated text-primary'
                }`}
              >
                {opt === 0 ? 'Off' : opt === -1 ? 'End of track' : `${opt}m`}
              </button>
            ))}
          </div>
        )}

        {/* Primary CTA Pill + Share */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              navigate(
                `/notebook?ref=audio&id=${encodeURIComponent(currentTrack.id)}&t=${Math.floor(positionSec)}`
              );
            }}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-md"
          >
            <Bookmark className="h-4 w-4" />
            Save timestamp to Notebook
          </button>
          <button
            type="button"
            aria-label="Share track at current timestamp"
            onClick={() => {
              setExpanded(false);
              const params = new URLSearchParams({
                card: 'audio_ts',
                title: `${currentTrack.title} (${formatTimestamp(positionSec)})`,
                url: `/media/track/${encodeURIComponent(currentTrack.id)}?t=${Math.floor(positionSec)}`,
              });
              navigate(`/community?${params.toString()}`);
            }}
            className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-border bg-surface text-primary hover:border-accent"
          >
            <Share2 className="h-4 w-4" />
          </button>
        </div>

        <p className="flex items-center justify-center gap-1.5 text-xs text-secondary">
          <Download className="h-3.5 w-3.5" />
          Available offline only after download.
        </p>

        {/* Structured Queue: Now Playing / Next in Queue / Next From (MED-QUE-01..03) */}
        <div className="border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={openPanel === 'queue'}
            onClick={() => setOpenPanel((p) => (p === 'queue' ? 'none' : 'queue'))}
            className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-xs font-semibold uppercase tracking-wide text-secondary hover:bg-surface hover:text-primary"
          >
            <span className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 text-accent" /> Queue ({userQueue.length + contextQueue.length})
            </span>
            <span>{openPanel === 'queue' ? 'Hide' : 'Show'}</span>
          </button>

          {openPanel === 'queue' && (
            <div className="mt-2 space-y-4 text-xs">
              {userQueue.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-accent">Next in Queue</span>
                    <button type="button" onClick={clearUserQueue} className="text-danger underline">
                      Clear
                    </button>
                  </div>
                  {userQueue.map((entry, idx) => (
                    <div key={entry.queueItemId} className="flex items-center justify-between gap-2 rounded-xl border border-accent/30 bg-surface px-3 py-2">
                      <button type="button" onClick={() => jumpToQueueItem(entry.queueItemId)} className="min-w-0 flex-1 text-left">
                        <p className="truncate font-semibold text-primary">{entry.track.title}</p>
                        <p className="truncate text-secondary">{entry.track.speaker_or_artist}</p>
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button type="button" aria-label="Move up" disabled={idx === 0} onClick={() => moveQueueItemById('user', entry.queueItemId, 'up')} className="p-1 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Move down" disabled={idx === userQueue.length - 1} onClick={() => moveQueueItemById('user', entry.queueItemId, 'down')} className="p-1 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Remove" onClick={() => removeQueueItemById(entry.queueItemId)} className="p-1 text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <span className="font-semibold text-secondary">Next From: {contextLabel}</span>
                {contextQueue.length === 0 ? (
                  <p className="text-secondary">End of collection.</p>
                ) : (
                  contextQueue.slice(0, 15).map((entry, idx) => (
                    <div key={entry.queueItemId} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                      <button type="button" onClick={() => jumpToQueueItem(entry.queueItemId)} className="min-w-0 flex-1 text-left">
                        <p className="truncate font-medium text-primary">{entry.track.title}</p>
                        <p className="truncate text-secondary">{entry.track.speaker_or_artist}</p>
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button type="button" aria-label="Move up" disabled={idx === 0} onClick={() => moveQueueItemById('context', entry.queueItemId, 'up')} className="p-1 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Move down" disabled={idx === contextQueue.length - 1} onClick={() => moveQueueItemById('context', entry.queueItemId, 'down')} className="p-1 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Remove" onClick={() => removeQueueItemById(entry.queueItemId)} className="p-1 text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
