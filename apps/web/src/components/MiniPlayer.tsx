import {
  ChevronUp,
  Headphones,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatTimestamp } from '@christian-hub/shared';
import { useMediaFocus, usePlaybackPosition } from '../context/MediaFocusContext';

export function MiniPlayer() {
  const { t } = useTranslation();
  const {
    currentTrack,
    playbackStatus,
    playbackError,
    volume,
    muted,
    setExpanded,
    toggleHostedPlayback,
    retryPlayback,
    nextTrack,
    seekTo,
    setVolume,
    toggleMute,
  } = useMediaFocus();
  const positionSec = usePlaybackPosition();

  if (!currentTrack) return null;

  const isPlaying = playbackStatus === 'playing';
  const isBuffering = playbackStatus === 'buffering' || playbackStatus === 'loading';
  const isError = playbackStatus === 'error';
  const progressPct = Math.min(100, (positionSec / Math.max(1, currentTrack.duration_sec)) * 100);

  return (
    <div
      role="region"
      aria-label="Hosted audio mini-player"
      className="overflow-hidden rounded-2xl border border-border bg-elevated/95 text-primary shadow-xl backdrop-blur-md"
    >
      <div className="h-0.5 w-full bg-border">
        <div
          className={`h-full transition-all duration-300 ${isError ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="flex min-h-[66px] items-center justify-between gap-3 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={`Expand audio player for ${currentTrack.title}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left transition-opacity hover:opacity-90 lg:flex-initial lg:w-72"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-surface text-accent">
            {currentTrack.artwork_url ? (
              <img src={currentTrack.artwork_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <Headphones className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight text-primary">
              {currentTrack.title}
            </p>
            <p className={`mt-0.5 truncate text-xs ${isError ? 'text-danger' : 'text-secondary'}`}>
              {isError ? (playbackError ?? 'Playback error') : currentTrack.speaker_or_artist}
            </p>
          </div>
        </button>

        {/* Wider scrubber on tablet & desktop (SRS §4.3) */}
        <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
          <span className="text-[11px] text-secondary tabular-nums">{formatTimestamp(positionSec)}</span>
          <input
            type="range"
            aria-label="Seek position"
            min={0}
            max={Math.max(1, currentTrack.duration_sec)}
            step={1}
            value={Math.min(currentTrack.duration_sec, Math.floor(positionSec))}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="chub-scrubber min-w-0 flex-1"
          />
          <span className="text-[11px] text-secondary tabular-nums">
            {formatTimestamp(currentTrack.duration_sec)}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          {/* Desktop volume / mute (MED-PLY-09) */}
          <div className="hidden items-center gap-1 pr-2 lg:flex">
            <button
              type="button"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              onClick={toggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-full text-secondary hover:bg-surface hover:text-primary"
            >
              {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="chub-scrubber w-20"
            />
          </div>

          {isError ? (
            <button
              type="button"
              onClick={retryPlayback}
              aria-label="Retry playback"
              className="flex h-11 w-11 items-center justify-center rounded-full text-danger hover:bg-danger/10"
            >
              <RefreshCw className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleHostedPlayback}
              aria-label={isPlaying ? t('player.pause') : t('player.play')}
              className="flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-surface"
            >
              {isBuffering ? (
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
              ) : isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface hover:text-primary"
          >
            <SkipForward className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open full audio player"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface hover:text-primary"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
