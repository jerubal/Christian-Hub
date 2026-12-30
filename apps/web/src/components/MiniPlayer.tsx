import { ChevronUp, Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatTimestamp } from '@christian-hub/shared';
import { useMediaFocus } from '../context/MediaFocusContext';

export function MiniPlayer() {
  const { t } = useTranslation();
  const {
    currentTrack,
    focusState,
    positionSec,
    playbackRate,
    setExpanded,
    toggleHostedPlayback,
    skipHosted,
  } = useMediaFocus();

  if (!currentTrack) return null;

  const isPlaying = focusState === 'hosted_playing';
  const progressPct = Math.min(100, (positionSec / Math.max(1, currentTrack.duration_sec)) * 100);

  return (
    <div
      role="region"
      aria-label="Hosted audio mini-player"
      className="border-t border-border bg-surface text-primary shadow-sm"
    >
      <div className="h-0.5 w-full bg-border">
        <div className="h-full bg-accent transition-all" style={{ width: `${progressPct}%` }} />
      </div>
      <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-4">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="Expand audio player"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-canvas"
        >
          <ChevronUp className="h-4 w-4 shrink-0 text-secondary" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{currentTrack.title}</p>
            <p className="truncate text-xs text-secondary">
              {currentTrack.speaker_or_artist} · {formatTimestamp(positionSec)} /{' '}
              {formatTimestamp(currentTrack.duration_sec)} · {playbackRate}x
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => skipHosted(-15)}
            aria-label={t('player.skipBack')}
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-canvas"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleHostedPlayback}
            aria-label={isPlaying ? t('player.pause') : t('player.play')}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-white"
          >
            {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => skipHosted(15)}
            aria-label={t('player.skipForward')}
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-canvas"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
