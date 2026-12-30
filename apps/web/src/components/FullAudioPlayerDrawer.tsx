import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronLeft,
  Download,
  Headphones,
  ListMusic,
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

  const [openPanel, setOpenPanel] = useState<'none' | 'speed' | 'sleep' | 'queue'>('none');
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
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        {/* Header matching Evening Fellowship full player */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Collapse player"
            className="flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-elevated"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <span className="text-sm font-semibold text-primary">Hosted audio</span>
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
        <div className="mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-3xl border border-border/60 bg-surface shadow-xl">
          {currentTrack.artwork_url ? (
            <img
              src={currentTrack.artwork_url}
              alt={`${currentTrack.title} artwork`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-elevated text-accent">
              <Headphones className="h-20 w-20" />
            </div>
          )}
        </div>

        {/* Title & Subtitle */}
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-primary">{currentTrack.title}</h2>
          <p className="text-sm text-secondary">{currentTrack.speaker_or_artist}</p>
          {!currentTrack.stream_url && (
            <p className="text-xs text-warning">
              Preview playback clock — connect Cloudflare R2 audio URLs for live streaming.
            </p>
          )}
        </div>

        {/* Sleek Scrubber */}
        <div className="space-y-2">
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

        {/* Main Transport Controls */}
        <div className="flex items-center justify-center gap-4 pt-1">
          <button
            type="button"
            onClick={previousTrack}
            aria-label="Previous track"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors hover:bg-elevated hover:text-primary"
          >
            <SkipBack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => skipHosted(-15)}
            aria-label="Skip backward 15 seconds"
            className="relative flex h-12 w-12 items-center justify-center rounded-full text-primary transition-colors hover:bg-elevated"
          >
            <RotateCcw className="h-7 w-7 stroke-[1.75]" />
            <span className="absolute text-[9px] font-bold tabular-nums">15</span>
          </button>
          <button
            type="button"
            onClick={toggleHostedPlayback}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            {isPlaying ? (
              <Pause className="h-8 w-8 fill-current" />
            ) : (
              <Play className="h-8 w-8 translate-x-0.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => skipHosted(15)}
            aria-label="Skip forward 15 seconds"
            className="relative flex h-12 w-12 items-center justify-center rounded-full text-primary transition-colors hover:bg-elevated"
          >
            <RotateCw className="h-7 w-7 stroke-[1.75]" />
            <span className="absolute text-[9px] font-bold tabular-nums">15</span>
          </button>
          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors hover:bg-elevated hover:text-primary"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>

        {/* Speed & Sleep Timer Pill Chips */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-expanded={openPanel === 'speed'}
            onClick={() => setOpenPanel((p) => (p === 'speed' ? 'none' : 'speed'))}
            className={`flex flex-col items-center gap-1 rounded-2xl border px-3 py-2.5 transition-colors ${
              openPanel === 'speed'
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border bg-surface text-primary hover:bg-elevated'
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
            className={`flex flex-col items-center gap-1 rounded-2xl border px-3 py-2.5 transition-colors ${
              openPanel === 'sleep' || sleepMode !== 0
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border bg-surface text-primary hover:bg-elevated'
            }`}
          >
            <span className="flex items-center gap-1 rounded-full bg-elevated px-3 py-0.5 text-sm font-semibold">
              <Moon className="h-4 w-4" />
              {sleepRemainingSec > 0 ? formatTimestamp(sleepRemainingSec) : sleepMode === -1 ? 'End' : ''}
            </span>
            <span className="text-xs text-secondary">Sleep timer</span>
          </button>
        </div>

        {/* Expanded Speed Selector */}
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
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  playbackRate === speed
                    ? 'bg-accent text-accent-ink'
                    : 'bg-elevated text-primary hover:border-accent'
                }`}
              >
                {speed}×
              </button>
            ))}
          </div>
        )}

        {/* Expanded Sleep Timer Selector */}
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
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  sleepMode === opt
                    ? 'bg-accent text-accent-ink'
                    : 'bg-elevated text-primary'
                }`}
              >
                {opt === 0 ? 'Off' : opt === -1 ? 'End of track' : `${opt}m`}
              </button>
            ))}
          </div>
        )}

        {/* Primary CTA Pill: Save timestamp to Notebook */}
        <button
          type="button"
          onClick={() => {
            setExpanded(false);
            navigate(
              `/notebook?ref=audio&id=${encodeURIComponent(currentTrack.id)}&t=${Math.floor(positionSec)}`
            );
          }}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-3.5 text-sm font-semibold text-accent-ink shadow-md transition-opacity hover:opacity-95"
        >
          <Bookmark className="h-4 w-4" />
          Save timestamp to Notebook
        </button>

        {/* Quiet honest offline note */}
        <p className="flex items-center justify-center gap-1.5 text-xs text-secondary">
          <Download className="h-3.5 w-3.5" />
          Available offline only after download.
        </p>

        {/* Queue drawer toggle */}
        <div className="border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={openPanel === 'queue'}
            onClick={() => setOpenPanel((p) => (p === 'queue' ? 'none' : 'queue'))}
            className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-xs font-semibold uppercase tracking-wide text-secondary hover:bg-surface hover:text-primary"
          >
            <span className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 text-accent" /> Up next ({queue.length})
            </span>
            <span>{openPanel === 'queue' ? 'Hide' : 'Show'}</span>
          </button>

          {openPanel === 'queue' && (
            <div className="mt-2 space-y-2">
              {queue.map((track, idx) => (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                    idx === currentIndex
                      ? 'border-accent bg-accent/10'
                      : 'border-border bg-surface'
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
                      className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-elevated disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move track down"
                      disabled={idx === queue.length - 1}
                      onClick={() => moveQueueItem(idx, idx + 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-elevated disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${track.title} from queue`}
                      onClick={() => removeFromQueue(idx)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-danger hover:bg-danger/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
