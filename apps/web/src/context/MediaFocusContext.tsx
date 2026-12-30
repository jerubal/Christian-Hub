import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AudioTrackSummary } from '@christian-hub/shared';

export type MediaFocusState =
  | 'idle'
  | 'hosted_playing'
  | 'hosted_paused'
  | 'youtube_playing'
  | 'youtube_paused';

interface MediaFocusValue {
  focusState: MediaFocusState;
  currentTrack: AudioTrackSummary | null;
  positionSec: number;
  playbackRate: number;
  notice: string | null;
  playHostedTrack: (track: AudioTrackSummary, startAtSec?: number) => void;
  toggleHostedPlayback: () => void;
  skipHosted: (deltaSec: number) => void;
  setPlaybackRate: (rate: number) => void;
  notifyYouTubePlaying: () => void;
  notifyYouTubePaused: () => void;
  clearNotice: () => void;
}

const MediaFocusContext = createContext<MediaFocusValue | undefined>(undefined);

export function MediaFocusProvider({ children }: { children: ReactNode }) {
  const [focusState, setFocusState] = useState<MediaFocusState>('idle');
  const [currentTrack, setCurrentTrack] = useState<AudioTrackSummary | null>(null);
  const [positionSec, setPositionSec] = useState(0);
  const [playbackRate, setRateState] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.speaker_or_artist,
      album: 'Christian Society Hub',
    });
  }, [currentTrack]);

  const playHostedTrack = useCallback((track: AudioTrackSummary, startAtSec = 0) => {
    setCurrentTrack(track);
    setPositionSec(startAtSec);
    setFocusState('hosted_playing');
    setNotice(null);

    const el = audioRef.current;
    if (el && track.stream_url) {
      el.src = track.stream_url;
      el.currentTime = startAtSec;
      void el.play().catch(() => {
        // Sample demo tracks without real URLs keep simulated UI state cleanly
      });
    }
  }, []);

  const toggleHostedPlayback = useCallback(() => {
    setFocusState((prev) => {
      if (!currentTrack) return prev;
      if (prev === 'hosted_playing') {
        audioRef.current?.pause();
        return 'hosted_paused';
      }
      void audioRef.current?.play().catch(() => {});
      return 'hosted_playing';
    });
  }, [currentTrack]);

  const skipHosted = useCallback(
    (deltaSec: number) => {
      setPositionSec((prev) => {
        const limit = currentTrack?.duration_sec ?? Number.MAX_SAFE_INTEGER;
        const next = Math.max(0, Math.min(limit, prev + deltaSec));
        if (audioRef.current && currentTrack?.stream_url) {
          audioRef.current.currentTime = next;
        }
        return next;
      });
    },
    [currentTrack]
  );

  const setPlaybackRate = useCallback((rate: number) => {
    setRateState(Math.max(0.75, Math.min(2, rate)));
  }, []);

  const notifyYouTubePlaying = useCallback(() => {
    setFocusState((prev) => {
      if (prev === 'hosted_playing') {
        audioRef.current?.pause();
        setNotice('Paused hosted audio to play video.');
      }
      return 'youtube_playing';
    });
  }, []);

  const notifyYouTubePaused = useCallback(() => {
    setFocusState((prev) => (prev === 'youtube_playing' ? 'youtube_paused' : prev));
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  return (
    <MediaFocusContext.Provider
      value={{
        focusState,
        currentTrack,
        positionSec,
        playbackRate,
        notice,
        playHostedTrack,
        toggleHostedPlayback,
        skipHosted,
        setPlaybackRate,
        notifyYouTubePlaying,
        notifyYouTubePaused,
        clearNotice,
      }}
    >
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => setPositionSec(e.currentTarget.currentTime)}
        onEnded={() => setFocusState('hosted_paused')}
        className="hidden"
      />
      {children}
    </MediaFocusContext.Provider>
  );
}

export function useMediaFocus(): MediaFocusValue {
  const ctx = useContext(MediaFocusContext);
  if (!ctx) throw new Error('useMediaFocus must be used inside MediaFocusProvider');
  return ctx;
}
