import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Headphones,
  Moon,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  PLAYBACK_SPEEDS,
  SLEEP_TIMER_OPTIONS,
  formatTimestamp,
} from '@christian-hub/shared';
import { useMediaFocus } from '../context/MediaFocusContext';
import { useModalA11y } from '../lib/useModalA11y';

export function FullAudioPlayerDrawer() {
  const navigate = useNavigate();
  const {
    currentTrack,
    focusState,
    positionSec,
    playbackRate,
    sleepMode,
    sleepRemainingSec,
    queue,
    currentIndex,
    expanded,
    setExpanded,
    toggleHostedPlayback,
    previousTrack,
    nextTrack,
    seekTo,
    skipHosted,
    setPlaybackRate,
    setSleepTimer,
    playQueue,
    moveQueueItem,
    removeFromQueue,
  } = useMediaFocus();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(expanded && Boolean(currentTrack), dialogRef, () => setExpanded(false));

  if (!currentTrack) return null;
  const isPlaying = focusState === 'hosted_playing';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Full audio player"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-canvas text-primary"
    >
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Collapse player"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface hover:bg-canvas"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
          <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
            Now Playing
          </span>
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              navigate(
                `/notebook?ref=audio&id=${encodeURIComponent(currentTrack.id)}&t=${Math.floor(positionSec)}`
              );
            }}
            aria-label="Save timestamp to notebook"
            className="flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-2 text-xs font-medium hover:bg-canvas"
          >
            <NotebookPen className="h-3.5 w-3.5" /> Save TS
          </button>
        </div>

        {/* Artwork & meta */}
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-border bg-accent/10 text-accent shadow-sm">
            {currentTrack.artwork_url ? (
              <img
                src={currentTrack.artwork_url}
                alt={`${currentTrack.title} cover art`}
                className="h-full w-full object-cover"
              />
            ) : (
              <Headphones className="h-16 w-16" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold">{currentTrack.title}</h2>
            <p className="text-sm text-secondary">{currentTrack.speaker_or_artist}</p>
            {!currentTrack.stream_url && (
              <p className="text-[11px] text-warning">
                Demo preview timer — connect hosted R2 audio URLs in Supabase for real streaming.
              </p>
            )}
          </div>
        </div>

        {/* Scrubber */}
        <div className="space-y-1">
          <input
            type="range"
            aria-label="Playback position"
            min={0}
            max={Math.max(1, currentTrack.duration_sec)}
            step={1}
            value={Math.min(currentTrack.duration_sec, Math.floor(positionSec))}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="w-full accent-accent"
          />
          <div className="flex justify-between text-xs text-secondary tabular-nums">
            <span>{formatTimestamp(positionSec)}</span>
            <span>{formatTimestamp(currentTrack.duration_sec)}</span>
          </div>
        </div>

        {/* Main transport controls */}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={previousTrack}
            aria-label="Previous track"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface hover:bg-canvas"
          >
            <SkipBack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => skipHosted(-15)}
            aria-label="Skip backward 15 seconds"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface hover:bg-canvas"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggleHostedPlayback}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-white shadow-md"
          >
            {isPlaying ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7" />}
          </button>
          <button
            type="button"
            onClick={() => skipHosted(15)}
            aria-label="Skip forward 15 seconds"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface hover:bg-canvas"
          >
            <RotateCw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface hover:bg-canvas"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>

        {/* Playback Speed */}
        <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
            Playback Speed
          </h3>
          <div className="flex flex-wrap gap-2">
            {PLAYBACK_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={playbackRate === speed}
                onClick={() => setPlaybackRate(speed)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  playbackRate === speed
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-canvas text-primary'
                }`}
              >
                {speed}x
              </button>
            ))}
          </div>
        </section>

        {/* Sleep Timer */}
        <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-secondary">
              <Moon className="h-3.5 w-3.5" /> Sleep Timer
            </h3>
            {sleepRemainingSec > 0 && (
              <span className="text-xs font-medium text-accent tabular-nums">
                {formatTimestamp(sleepRemainingSec)} left
              </span>
            )}
            {sleepMode === -1 && (
              <span className="text-xs font-medium text-accent">Stops after track</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {SLEEP_TIMER_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={sleepMode === opt}
                onClick={() => setSleepTimer(opt)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  sleepMode === opt
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-canvas text-primary'
                }`}
              >
                {opt === 0 ? 'Off' : opt === -1 ? 'End of track' : `${opt}m`}
              </button>
            ))}
          </div>
        </section>

        {/* Queue Management */}
        <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
            Queue ({queue.length})
          </h3>
          <div className="space-y-2">
            {queue.map((track, idx) => (
              <div
                key={track.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                  idx === currentIndex
                    ? 'border-accent bg-accent/10'
                    : 'border-border bg-canvas'
                }`}
              >
                <button
                  type="button"
                  onClick={() => playQueue(queue, idx, 0)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium">{track.title}</p>
                  <p className="truncate text-xs text-secondary">{track.speaker_or_artist}</p>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move track up"
                    disabled={idx === 0}
                    onClick={() => moveQueueItem(idx, idx - 1)}
                    className="rounded p-1 hover:bg-surface disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move track down"
                    disabled={idx === queue.length - 1}
                    onClick={() => moveQueueItem(idx, idx + 1)}
                    className="rounded p-1 hover:bg-surface disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${track.title} from queue`}
                    onClick={() => removeFromQueue(idx)}
                    className="rounded p-1 text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
