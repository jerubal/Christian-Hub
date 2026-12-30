import { ChevronUp, Headphones, Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMediaFocus } from '../context/MediaFocusContext';

export function MiniPlayer() {
  const { t } = useTranslation();
  const {
    currentTrack,
    focusState,
    positionSec,
    setExpanded,
    toggleHostedPlayback,
  } = useMediaFocus();

  if (!currentTrack) return null;

  const isPlaying = focusState === 'hosted_playing';
  const progressPct = Math.min(100, (positionSec / Math.max(1, currentTrack.duration_sec)) * 100);

  return (
    <div
      role="region"
      aria-label="Hosted audio mini-player"
      className="overflow-hidden rounded-2xl border border-border bg-elevated/95 text-primary shadow-lg backdrop-blur-md"
    >
      <div className="h-0.5 w-full bg-border">
        <div className="h-full bg-accent transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>
      <div className="flex h-[66px] items-center justify-between gap-3 px-3">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={`Expand audio player for ${currentTrack.title}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left transition-colors hover:opacity-90"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-surface text-accent">
            {currentTrack.artwork_url ? (
              <img
                src={currentTrack.artwork_url}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <Headphones className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight text-primary">
              {currentTrack.title}
            </p>
            <p className="mt-0.5 truncate text-xs text-secondary">
              {currentTrack.speaker_or_artist}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleHostedPlayback}
            aria-label={isPlaying ? t('player.pause') : t('player.play')}
            className="flex h-11 w-11 items-center justify-center rounded-full text-primary transition-colors hover:bg-surface"
          >
            {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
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
