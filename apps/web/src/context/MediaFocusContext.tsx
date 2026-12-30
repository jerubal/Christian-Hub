import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clampPlaybackPosition,
  computeRemainingSleepSec,
  type AudioTrackSummary,
  type SleepTimerOption,
} from '@christian-hub/shared';
import { localDb } from '../lib/db';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

export type MediaFocusState =
  | 'idle'
  | 'hosted_playing'
  | 'hosted_paused'
  | 'youtube_playing'
  | 'youtube_paused';

interface YouTubeController {
  pause: () => void;
}

interface StoredProgress {
  track_id: string;
  position_sec: number;
  playback_rate: number;
  updated_at: string;
}

const LOCAL_PROGRESS_KEY = 'chub-playback-progress';

function readLocalProgressMap(): Record<string, StoredProgress> {
  try {
    const raw = localStorage.getItem(LOCAL_PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredProgress>) : {};
  } catch {
    return {};
  }
}

function writeLocalProgress(entry: StoredProgress): void {
  try {
    const map = readLocalProgressMap();
    map[entry.track_id] = entry;
    localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedTrackPosition(trackId: string): number {
  return readLocalProgressMap()[trackId]?.position_sec ?? 0;
}

interface MediaFocusValue {
  focusState: MediaFocusState;
  queue: AudioTrackSummary[];
  currentIndex: number;
  currentTrack: AudioTrackSummary | null;
  positionSec: number;
  playbackRate: number;
  sleepMode: SleepTimerOption;
  sleepRemainingSec: number;
  expanded: boolean;
  notice: string | null;
  setExpanded: (open: boolean) => void;
  playHostedTrack: (track: AudioTrackSummary, startAtSec?: number) => void;
  playQueue: (tracks: AudioTrackSummary[], startIndex?: number, startAtSec?: number) => void;
  enqueueTrack: (track: AudioTrackSummary) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  toggleHostedPlayback: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  seekTo: (sec: number) => void;
  skipHosted: (deltaSec: number) => void;
  setPlaybackRate: (rate: number) => void;
  setSleepTimer: (option: SleepTimerOption) => void;
  registerYouTubeController: (ctrl: YouTubeController | null) => void;
  notifyYouTubePlaying: () => void;
  notifyYouTubePaused: () => void;
  clearNotice: () => void;
}

const MediaFocusContext = createContext<MediaFocusValue | undefined>(undefined);

export function MediaFocusProvider({ children }: { children: ReactNode }) {
  const { authUser } = useAuth();
  const [focusState, setFocusState] = useState<MediaFocusState>('idle');
  const [queue, setQueue] = useState<AudioTrackSummary[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [positionSec, setPositionSec] = useState(0);
  const [playbackRate, setRateState] = useState(1);
  const [sleepMode, setSleepModeState] = useState<SleepTimerOption>(0);
  const [sleepTargetMs, setSleepTargetMs] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytControllerRef = useRef<YouTubeController | null>(null);
  const lastRemoteSaveRef = useRef<number>(0);
  const objectUrlRef = useRef<string | null>(null);
  const hlsRef = useRef<{ destroy: () => void } | null>(null);

  const currentTrack = queue[currentIndex] ?? null;

  // Refs for stable event listeners & intervals
  const posRef = useRef(positionSec);
  const trackRef = useRef<AudioTrackSummary | null>(currentTrack);
  const rateRef = useRef(playbackRate);
  const userIdRef = useRef<string | null>(authUser?.id ?? null);
  posRef.current = positionSec;
  trackRef.current = currentTrack;
  rateRef.current = playbackRate;
  userIdRef.current = authUser?.id ?? null;

  const persistProgress = useCallback(async (forceRemote = false, completed = false) => {
    const track = trackRef.current;
    if (!track) return;
    const pos = clampPlaybackPosition(posRef.current, track.duration_sec);
    const rate = rateRef.current;
    const nowIso = new Date().toISOString();

    writeLocalProgress({
      track_id: track.id,
      position_sec: pos,
      playback_rate: rate,
      updated_at: nowIso,
    });

    const uid = userIdRef.current;
    if (!supabase || !uid) return;
    const now = Date.now();
    if (!forceRemote && now - lastRemoteSaveRef.current < 10_000) return;
    lastRemoteSaveRef.current = now;

    // Ignore non-UUID demo track IDs against Postgres foreign keys
    if (!/^[0-9a-f-]{36}$/i.test(track.id)) return;
    await supabase.from('playback_progress').upsert({
      user_id: uid,
      track_id: track.id,
      position_sec: pos,
      playback_rate: rate,
      completed,
      updated_at: nowIso,
    });
  }, []);

  const pauseActiveYouTube = useCallback(() => {
    try {
      ytControllerRef.current?.pause();
    } catch {
      // Player may have unmounted
    }
  }, []);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const revokeCurrentObjectUrl = useCallback(() => {
    destroyHls();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, [destroyHls]);

  const loadTrackAudio = useCallback((track: AudioTrackSummary, startAtSec: number) => {
    const clamped = clampPlaybackPosition(startAtSec, track.duration_sec);
    setPositionSec(clamped);
    const el = audioRef.current;
    if (!el) return;

    revokeCurrentObjectUrl();

    // Check IndexedDB offline audio Blob first (FR-AUD-06), then fall back to stream_url
    void (async () => {
      try {
        const offline = await localDb.audio_offline.get(track.id);
        if (trackRef.current?.id !== track.id) return;
        if (offline?.blob) {
          const objUrl = URL.createObjectURL(offline.blob);
          objectUrlRef.current = objUrl;
          el.src = objUrl;
          el.currentTime = clamped;
          el.playbackRate = rateRef.current;
          void el.play().catch(() => {});
          return;
        }
      } catch {
        // Proceed to network stream fallback
      }

      if (trackRef.current?.id !== track.id) return;
      if (track.stream_url) {
        const isHls = track.stream_url.toLowerCase().includes('.m3u8');
        if (isHls && !el.canPlayType('application/vnd.apple.mpegurl')) {
          try {
            const { default: Hls } = await import('hls.js');
            if (trackRef.current?.id !== track.id) return;
            if (Hls.isSupported()) {
              const hls = new Hls({ enableWorker: true });
              hlsRef.current = hls;
              hls.loadSource(track.stream_url);
              hls.attachMedia(el);
              hls.on(Hls.Events.MANIFEST_PARSED, () => {
                el.currentTime = clamped;
                el.playbackRate = rateRef.current;
                void el.play().catch(() => {});
              });
              return;
            }
          } catch {
            // Fall through to native audio assignment
          }
        }
        el.src = track.stream_url;
        el.currentTime = clamped;
        el.playbackRate = rateRef.current;
        void el.play().catch(() => {
          // Autoplay restriction or demo URL
        });
      } else {
        el.pause();
        el.removeAttribute('src');
      }
    })();
  }, [revokeCurrentObjectUrl]);

  useEffect(() => {
    return () => revokeCurrentObjectUrl();
  }, [revokeCurrentObjectUrl]);

  const playQueue = useCallback(
    (tracks: AudioTrackSummary[], startIndex = 0, startAtSec?: number) => {
      if (tracks.length === 0) return;
      const safeIndex = Math.max(0, Math.min(tracks.length - 1, startIndex));
      const target = tracks[safeIndex];
      if (!target) return;

      pauseActiveYouTube();
      setQueue(tracks);
      setCurrentIndex(safeIndex);
      setFocusState('hosted_playing');
      setNotice(null);
      loadTrackAudio(target, startAtSec ?? getSavedTrackPosition(target.id));
    },
    [pauseActiveYouTube, loadTrackAudio]
  );

  const playHostedTrack = useCallback(
    (track: AudioTrackSummary, startAtSec?: number) => {
      const existingIdx = queue.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        pauseActiveYouTube();
        setCurrentIndex(existingIdx);
        setFocusState('hosted_playing');
        setNotice(null);
        loadTrackAudio(track, startAtSec ?? getSavedTrackPosition(track.id));
        return;
      }
      playQueue([track, ...queue], 0, startAtSec);
    },
    [queue, pauseActiveYouTube, loadTrackAudio, playQueue]
  );

  const enqueueTrack = useCallback((track: AudioTrackSummary) => {
    setQueue((prev) => {
      if (prev.some((item) => item.id === track.id)) return prev;
      return [...prev, track];
    });
    setNotice(`Queued "${track.title}"`);
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const next = prev.filter((_, i) => i !== index);
        if (next.length === 0) {
          audioRef.current?.pause();
          setFocusState('idle');
          setExpanded(false);
          setCurrentIndex(0);
        } else if (index < currentIndex) {
          setCurrentIndex((c) => Math.max(0, c - 1));
        } else if (index === currentIndex) {
          const clampedIdx = Math.min(currentIndex, next.length - 1);
          setCurrentIndex(clampedIdx);
          const nextTrack = next[clampedIdx];
          if (nextTrack && focusState === 'hosted_playing') {
            loadTrackAudio(nextTrack, 0);
          }
        }
        return next;
      });
    },
    [currentIndex, focusState, loadTrackAudio]
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      setQueue((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const copy = [...prev];
        const [moved] = copy.splice(fromIndex, 1);
        if (!moved) return prev;
        copy.splice(toIndex, 0, moved);
        setCurrentIndex((cur) => {
          if (cur === fromIndex) return toIndex;
          if (fromIndex < cur && toIndex >= cur) return cur - 1;
          if (fromIndex > cur && toIndex <= cur) return cur + 1;
          return cur;
        });
        return copy;
      });
    },
    []
  );

  const toggleHostedPlayback = useCallback(() => {
    setFocusState((prev) => {
      if (!trackRef.current) return prev;
      if (prev === 'hosted_playing') {
        audioRef.current?.pause();
        void persistProgress(true);
        return 'hosted_paused';
      }
      pauseActiveYouTube();
      if (trackRef.current.stream_url) {
        void audioRef.current?.play().catch(() => {});
      }
      return 'hosted_playing';
    });
  }, [pauseActiveYouTube, persistProgress]);

  const seekTo = useCallback((sec: number) => {
    const track = trackRef.current;
    const clamped = clampPlaybackPosition(sec, track?.duration_sec ?? Number.MAX_SAFE_INTEGER);
    setPositionSec(clamped);
    if (audioRef.current && track?.stream_url) {
      audioRef.current.currentTime = clamped;
    }
    void persistProgress(false);
  }, [persistProgress]);

  const skipHosted = useCallback(
    (deltaSec: number) => {
      seekTo(posRef.current + deltaSec);
    },
    [seekTo]
  );

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    const nextIdx = (currentIndex + 1) % queue.length;
    const next = queue[nextIdx];
    if (!next) return;
    void persistProgress(true, true);
    pauseActiveYouTube();
    setCurrentIndex(nextIdx);
    setFocusState('hosted_playing');
    loadTrackAudio(next, 0);
  }, [queue, currentIndex, persistProgress, pauseActiveYouTube, loadTrackAudio]);

  const previousTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (posRef.current > 5) {
      seekTo(0);
      return;
    }
    const prevIdx = (currentIndex - 1 + queue.length) % queue.length;
    const prev = queue[prevIdx];
    if (!prev) return;
    pauseActiveYouTube();
    setCurrentIndex(prevIdx);
    setFocusState('hosted_playing');
    loadTrackAudio(prev, 0);
  }, [queue, currentIndex, seekTo, pauseActiveYouTube, loadTrackAudio]);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.75, Math.min(2, rate));
    setRateState(clamped);
    if (audioRef.current) audioRef.current.playbackRate = clamped;
  }, []);

  const setSleepTimer = useCallback((option: SleepTimerOption) => {
    setSleepModeState(option);
    if (option > 0) {
      const target = Date.now() + option * 60_000;
      setSleepTargetMs(target);
      setSleepRemainingSec(option * 60);
    } else {
      setSleepTargetMs(null);
      setSleepRemainingSec(0);
    }
  }, []);

  const registerYouTubeController = useCallback((ctrl: YouTubeController | null) => {
    ytControllerRef.current = ctrl;
  }, []);

  const notifyYouTubePlaying = useCallback(() => {
    setFocusState((prev) => {
      if (prev === 'hosted_playing') {
        audioRef.current?.pause();
        void persistProgress(true);
        setNotice('Paused hosted audio to play video.');
      }
      return 'youtube_playing';
    });
  }, [persistProgress]);

  const notifyYouTubePaused = useCallback(() => {
    setFocusState((prev) => (prev === 'youtube_playing' ? 'youtube_paused' : prev));
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  // Simulated clock for demo tracks without live stream_url so every control works cleanly
  useEffect(() => {
    if (focusState !== 'hosted_playing' || !currentTrack || currentTrack.stream_url) return;
    const timer = window.setInterval(() => {
      setPositionSec((prev) => {
        const next = prev + playbackRate;
        if (next >= currentTrack.duration_sec) {
          if (sleepMode === -1) {
            setSleepModeState(0);
            setFocusState('hosted_paused');
            return currentTrack.duration_sec;
          }
          window.setTimeout(() => nextTrack(), 0);
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [focusState, currentTrack, playbackRate, sleepMode, nextTrack]);

  // Throttled playback_progress persistence (every 10s while playing + on unload)
  useEffect(() => {
    if (focusState !== 'hosted_playing') return;
    const id = window.setInterval(() => {
      void persistProgress(false);
    }, 10_000);
    return () => window.clearInterval(id);
  }, [focusState, persistProgress]);

  useEffect(() => {
    const onUnload = () => {
      void persistProgress(true);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [persistProgress]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepTargetMs) return;
    const id = window.setInterval(() => {
      const remaining = computeRemainingSleepSec(sleepTargetMs, Date.now());
      setSleepRemainingSec(remaining);
      if (remaining === 0) {
        setSleepTargetMs(null);
        setSleepModeState(0);
        audioRef.current?.pause();
        setFocusState((prev) => (prev === 'hosted_playing' ? 'hosted_paused' : prev));
        setNotice('Sleep timer ended — playback paused.');
        void persistProgress(true);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTargetMs, persistProgress]);

  // OS Lock-screen Media Session API handlers (FR-AUD-02)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.speaker_or_artist,
      album: 'Christian Society Hub',
      artwork: currentTrack.artwork_url
        ? [
            { src: currentTrack.artwork_url, sizes: '192x192' },
            { src: currentTrack.artwork_url, sizes: '512x512' },
          ]
        : undefined,
    });
    const safeHandle = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser
      }
    };
    safeHandle('play', () => toggleHostedPlayback());
    safeHandle('pause', () => toggleHostedPlayback());
    safeHandle('previoustrack', () => previousTrack());
    safeHandle('nexttrack', () => nextTrack());
    safeHandle('seekbackward', () => skipHosted(-15));
    safeHandle('seekforward', () => skipHosted(15));
    safeHandle('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
  }, [currentTrack, toggleHostedPlayback, previousTrack, nextTrack, skipHosted, seekTo]);

  return (
    <MediaFocusContext.Provider
      value={{
        focusState,
        queue,
        currentIndex,
        currentTrack,
        positionSec,
        playbackRate,
        sleepMode,
        sleepRemainingSec,
        expanded,
        notice,
        setExpanded,
        playHostedTrack,
        playQueue,
        enqueueTrack,
        removeFromQueue,
        moveQueueItem,
        toggleHostedPlayback,
        nextTrack,
        previousTrack,
        seekTo,
        skipHosted,
        setPlaybackRate,
        setSleepTimer,
        registerYouTubeController,
        notifyYouTubePlaying,
        notifyYouTubePaused,
        clearNotice,
      }}
    >
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => setPositionSec(e.currentTarget.currentTime)}
        onEnded={() => {
          if (sleepMode === -1) {
            setSleepModeState(0);
            setFocusState('hosted_paused');
            void persistProgress(true, true);
          } else {
            nextTrack();
          }
        }}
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
