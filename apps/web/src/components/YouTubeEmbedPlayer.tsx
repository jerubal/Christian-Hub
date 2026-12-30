import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ExternalLink, VideoOff } from 'lucide-react';
import { buildYouTubeWatchUrl, isSafeYouTubeVideoId } from '@christian-hub/shared';
import { useMediaFocus } from '../context/MediaFocusContext';

interface YTPlayerInstance {
  getCurrentTime: () => number;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  pauseVideo: () => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    PLAYING: number;
    PAUSED: number;
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube IFrame API loaded without Player constructor'));
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      ytApiPromise = null;
      reject(new Error('Unable to load YouTube IFrame API'));
    };
    document.head.appendChild(script);
  });

  return ytApiPromise;
}

export interface YouTubeEmbedHandle {
  getCurrentTime: () => number;
  seekTo: (seconds: number) => void;
}

interface Props {
  youtubeVideoId: string;
  startSec?: number;
  onUnavailable?: () => void;
}

export const YouTubeEmbedPlayer = forwardRef<YouTubeEmbedHandle, Props>(
  function YouTubeEmbedPlayer({ youtubeVideoId, startSec = 0, onUnavailable }, ref) {
    const { registerYouTubeController, notifyYouTubePlaying, notifyYouTubePaused } =
      useMediaFocus();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const [failed, setFailed] = useState(false);

    const safeId = isSafeYouTubeVideoId(youtubeVideoId);

    useImperativeHandle(ref, () => ({
      getCurrentTime() {
        try {
          return playerRef.current?.getCurrentTime() ?? startSec;
        } catch {
          return startSec;
        }
      },
      seekTo(seconds: number) {
        try {
          playerRef.current?.seekTo(Math.max(0, seconds), true);
        } catch {
          // Ignore seek errors before ready
        }
      },
    }));

    useEffect(() => {
      const wrapper = containerRef.current;
      if (!safeId || !wrapper) {
        setFailed(true);
        return;
      }

      let cancelled = false;
      setFailed(false);

      // Fresh mount node per effect run keeps React 18 StrictMode safe
      // (YouTube IFrame API replaces the passed element with an <iframe>).
      const mountEl = document.createElement('div');
      mountEl.className = 'h-full w-full';
      wrapper.innerHTML = '';
      wrapper.appendChild(mountEl);

      void loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled) return;
          const player = new YT.Player(mountEl, {
            videoId: youtubeVideoId,
            playerVars: {
              rel: 0,
              playsinline: 1,
              start: Math.max(0, Math.floor(startSec)),
            },
            events: {
              onStateChange: (event) => {
                if (event.data === YT.PlayerState.PLAYING) {
                  notifyYouTubePlaying();
                } else if (
                  event.data === YT.PlayerState.PAUSED ||
                  event.data === YT.PlayerState.ENDED
                ) {
                  notifyYouTubePaused();
                }
              },
              onError: () => {
                setFailed(true);
                onUnavailable?.();
              },
            },
          });
          playerRef.current = player;
          registerYouTubeController({
            pause: () => player.pauseVideo(),
          });
        })
        .catch(() => {
          if (!cancelled) {
            setFailed(true);
            onUnavailable?.();
          }
        });

      return () => {
        cancelled = true;
        registerYouTubeController(null);
        notifyYouTubePaused();
        try {
          playerRef.current?.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
        wrapper.innerHTML = '';
      };
    }, [
      safeId,
      youtubeVideoId,
      startSec,
      registerYouTubeController,
      notifyYouTubePlaying,
      notifyYouTubePaused,
      onUnavailable,
    ]);

    if (!safeId || failed) {
      return (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface p-6 text-center">
          <VideoOff className="h-8 w-8 text-secondary" />
          <p className="text-sm font-semibold">This video is currently unavailable in the embed player.</p>
          <p className="max-w-sm text-xs text-secondary">
            It may be offline, region-restricted, deleted, or embedding may be disabled by the
            channel owner.
          </p>
          <a
            href={buildYouTubeWatchUrl(youtubeVideoId, startSec)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
          >
            Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      );
    }

    // Zero overlays on top of YouTube iframe (strict ToS compliance per ADR-0003)
    return (
      <div className="space-y-1.5">
        <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
          <div ref={containerRef} className="h-full w-full" />
        </div>
        <p className="text-[11px] text-secondary">
          Online only — offline downloads and screen-off listening apply only to hosted audio.
        </p>
      </div>
    );
  }
);
