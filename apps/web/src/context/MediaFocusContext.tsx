import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  INITIAL_PLAYER_STATE,
  clampPlaybackPosition,
  computeRemainingSleepSec,
  mediaPlayerReducer,
  type AudioTrackSummary,
  type MediaPlayerState,
  type PlaybackStatus,
  type QueueEntry,
  type RepeatMode,
  type SleepTimerOption,
} from '@christian-hub/shared';
import {
  loadMergedPlaybackProgress,
  readLocalProgressMap,
  recordListeningHistory,
} from '../features/media/data/media-repository';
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

const LOCAL_PROGRESS_KEY = 'chub-playback-progress';
const SAVED_QUEUE_KEY = 'chub-media-saved-queue';

function writeLocalProgress(entry: {
  track_id: string;
  position_sec: number;
  playback_rate: number;
  completed?: boolean;
  updated_at: string;
}): void {
  try {
    const map = readLocalProgressMap();
    map[entry.track_id] = entry;
    localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedTrackPosition(trackId: string): number {
  const rec = readLocalProgressMap()[trackId];
  if (!rec || rec.completed) return 0; // MED-PLY-07: finished tracks start from 0:00
  return rec.position_sec ?? 0;
}

// Separate high-frequency playback position context so lists do NOT re-render every second (SRS §8.2)
const PlaybackPositionContext = createContext<number>(0);
export function usePlaybackPosition(): number {
  return useContext(PlaybackPositionContext);
}

interface MediaFocusValue {
  focusState: MediaFocusState;
  playerState: MediaPlayerState;
  playbackStatus: PlaybackStatus;
  playbackError: string | null;
  queue: AudioTrackSummary[];
  currentIndex: number;
  currentTrack: AudioTrackSummary | null;
  userQueue: QueueEntry[];
  contextQueue: QueueEntry[];
  contextLabel: string;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  positionSec: number;
  playbackRate: number;
  sleepMode: SleepTimerOption;
  sleepRemainingSec: number;
  expanded: boolean;
  notice: string | null;
  setExpanded: (open: boolean) => void;
  playHostedTrack: (track: AudioTrackSummary, startAtSec?: number | null) => void;
  playQueue: (
    tracks: readonly AudioTrackSummary[],
    startIndex?: number,
    startAtSec?: number | null,
    options?: { contextLabel?: string; shuffle?: boolean }
  ) => void;
  playNextInQueue: (track: AudioTrackSummary) => void;
  enqueueTrack: (track: AudioTrackSummary) => void;
  jumpToQueueItem: (queueItemId: string) => void;
  moveQueueItemById: (list: 'user' | 'context', queueItemId: string, direction: 'up' | 'down') => void;
  removeQueueItemById: (queueItemId: string) => void;
  clearUserQueue: () => void;
  clearAllQueue: () => void;
  toggleHostedPlayback: () => void;
  retryPlayback: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  seekTo: (sec: number) => void;
  skipHosted: (deltaSec: number) => void;
  setPlaybackRate: (rate: number) => void;
  setSleepTimer: (option: SleepTimerOption) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  registerYouTubeController: (ctrl: YouTubeController | null) => void;
  notifyYouTubePlaying: () => void;
  notifyYouTubePaused: () => void;
  clearNotice: () => void;
}

const MediaFocusContext = createContext<MediaFocusValue | undefined>(undefined);

export function MediaFocusProvider({ children }: { children: ReactNode }) {
  const { authUser } = useAuth();
  const [state, dispatch] = useReducer(mediaPlayerReducer, INITIAL_PLAYER_STATE);
  const [ytActive, setYtActive] = useState<'none' | 'playing' | 'paused'>('none');
  const [positionSec, setPositionSec] = useState(0);
  const [playbackRate, setRateState] = useState(1);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [sleepMode, setSleepModeState] = useState<SleepTimerOption>(0);
  const [sleepTargetMs, setSleepTargetMs] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytControllerRef = useRef<YouTubeController | null>(null);
  const lastRemoteSaveRef = useRef(0);
  const objectUrlRef = useRef<string | null>(null);
  const hlsRef = useRef<{ destroy: () => void } | null>(null);
  const shouldPlayAfterLoadRef = useRef(false);
  const restoredRef = useRef(false);

  const currentTrack = state.currentItem?.track ?? null;

  const posRef = useRef(positionSec);
  const trackRef = useRef<AudioTrackSummary | null>(currentTrack);
  const rateRef = useRef(playbackRate);
  const userIdRef = useRef<string | null>(authUser?.id ?? null);
  const volRef = useRef(volume);
  const mutedRef = useRef(muted);
  posRef.current = positionSec;
  trackRef.current = currentTrack;
  rateRef.current = playbackRate;
  userIdRef.current = authUser?.id ?? null;
  volRef.current = volume;
  mutedRef.current = muted;

  const focusState: MediaFocusState = useMemo(() => {
    if (ytActive === 'playing') return 'youtube_playing';
    if (state.status === 'playing' || state.status === 'loading' || state.status === 'buffering') {
      return currentTrack ? 'hosted_playing' : 'idle';
    }
    if (ytActive === 'paused') return 'youtube_paused';
    if (currentTrack) return 'hosted_paused';
    return 'idle';
  }, [ytActive, state.status, currentTrack]);

  // Pull merged remote playback_progress on sign-in (BUG-02!)
  useEffect(() => {
    if (!authUser?.id) return;
    void loadMergedPlaybackProgress(authUser.id);
  }, [authUser?.id]);

  // Restore last saved queue on reload WITHOUT autoplaying (MED-QUE-04)
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const raw = localStorage.getItem(SAVED_QUEUE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        currentItem: QueueEntry | null;
        userQueue: QueueEntry[];
        contextQueue: QueueEntry[];
        contextLabel?: string;
        positionSec?: number;
      };
      if (saved.currentItem) {
        shouldPlayAfterLoadRef.current = false;
        dispatch({
          type: 'RESTORE_SESSION',
          currentItem: saved.currentItem,
          userQueue: saved.userQueue ?? [],
          contextQueue: saved.contextQueue ?? [],
          contextLabel: saved.contextLabel,
          positionSec: saved.positionSec ?? 0,
        });
      }
    } catch {
      // Ignore corrupt saved queue
    }
  }, []);

  // Persist queue snapshot cleanly (without causing autoplay on next load)
  useEffect(() => {
    try {
      if (!state.currentItem) {
        localStorage.removeItem(SAVED_QUEUE_KEY);
        return;
      }
      localStorage.setItem(
        SAVED_QUEUE_KEY,
        JSON.stringify({
          currentItem: state.currentItem,
          userQueue: state.userQueue,
          contextQueue: state.contextQueue,
          contextLabel: state.contextLabel,
          positionSec: Math.floor(posRef.current),
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [state.currentItem, state.userQueue, state.contextQueue, state.contextLabel]);

  const persistProgress = useCallback(async (forceRemote = false, completed = false) => {
    const track = trackRef.current;
    if (!track) return;
    const pos = completed ? 0 : clampPlaybackPosition(posRef.current, track.duration_sec);
    const rate = rateRef.current;
    const nowIso = new Date().toISOString();

    writeLocalProgress({
      track_id: track.id,
      position_sec: pos,
      playback_rate: rate,
      completed,
      updated_at: nowIso,
    });

    void recordListeningHistory(track.id, posRef.current, userIdRef.current);

    const uid = userIdRef.current;
    if (!supabase || !uid) return;
    const now = Date.now();
    if (!forceRemote && now - lastRemoteSaveRef.current < 10_000) return;
    lastRemoteSaveRef.current = now;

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
      // Player unmounted
    }
    setYtActive((cur) => (cur === 'playing' ? 'paused' : cur));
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

  // Single authoritative effect loading audio whenever loadSeq increments (fixes BUG-05!)
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    revokeCurrentObjectUrl();

    if (!currentTrack) {
      el.pause();
      el.removeAttribute('src');
      el.load();
      setPositionSec(0);
      return;
    }

    const startAt = clampPlaybackPosition(state.pendingSeekSec ?? 0, currentTrack.duration_sec);
    setPositionSec(startAt);
    let cancelled = false;
    const autoPlay = shouldPlayAfterLoadRef.current;

    void (async () => {
      const applyStart = (src: string, isBlob: boolean) => {
        if (cancelled) return;
        el.src = src;
        el.playbackRate = rateRef.current;
        el.volume = mutedRef.current ? 0 : volRef.current;
        const seekOnReady = () => {
          if (startAt > 0 && Number.isFinite(el.duration) && startAt < el.duration) {
            el.currentTime = startAt;
          } else if (startAt > 0 && !isBlob) {
            el.currentTime = startAt;
          }
        };
        if (el.readyState >= 1) seekOnReady();
        else el.addEventListener('loadedmetadata', seekOnReady, { once: true });

        if (autoPlay) {
          void el.play().then(
            () => {
              if (!cancelled) dispatch({ type: 'SET_STATUS', status: 'playing' });
            },
            () => {
              if (!cancelled) dispatch({ type: 'SET_STATUS', status: 'paused' });
            }
          );
        } else {
          dispatch({ type: 'SET_STATUS', status: 'paused' });
        }
      };

      try {
        const offline = await localDb.audio_offline.get(currentTrack.id);
        if (cancelled) return;
        if (offline?.blob) {
          const objUrl = URL.createObjectURL(offline.blob);
          objectUrlRef.current = objUrl;
          applyStart(objUrl, true);
          return;
        }
      } catch {
        // Proceed to stream URL
      }

      if (cancelled) return;
      if (currentTrack.stream_url) {
        const isHls = currentTrack.stream_url.toLowerCase().includes('.m3u8');
        if (isHls && !el.canPlayType('application/vnd.apple.mpegurl')) {
          try {
            const { default: Hls } = await import('hls.js');
            if (cancelled) return;
            if (Hls.isSupported()) {
              const hls = new Hls({ enableWorker: true });
              hlsRef.current = hls;
              hls.loadSource(currentTrack.stream_url);
              hls.attachMedia(el);
              hls.on(Hls.Events.MANIFEST_PARSED, () => {
                if (startAt > 0) el.currentTime = startAt;
                el.playbackRate = rateRef.current;
                el.volume = mutedRef.current ? 0 : volRef.current;
                if (autoPlay) {
                  void el.play().catch(() => dispatch({ type: 'SET_STATUS', status: 'paused' }));
                }
              });
              return;
            }
          } catch {
            // Fall back to direct URL assignment
          }
        }
        applyStart(currentTrack.stream_url, false);
      } else {
        dispatch({ type: 'SET_STATUS', status: 'error', error: 'No audio stream URL available for this track.' });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loadSeq]);

  useEffect(() => () => revokeCurrentObjectUrl(), [revokeCurrentObjectUrl]);

  // Apply volume & mute directly to audio element
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
    el.volume = Math.max(0, Math.min(1, volume));
  }, [volume, muted]);

  const playQueue = useCallback(
    (
      tracks: readonly AudioTrackSummary[],
      startIndex = 0,
      startAtSec?: number | null,
      options?: { contextLabel?: string; shuffle?: boolean }
    ) => {
      if (tracks.length === 0) return;
      const target = tracks[Math.max(0, Math.min(tracks.length - 1, startIndex))];
      if (!target) return;
      pauseActiveYouTube();
      setNotice(null);
      shouldPlayAfterLoadRef.current = true;
      const initialPos =
        startAtSec !== undefined && startAtSec !== null
          ? startAtSec
          : getSavedTrackPosition(target.id);
      dispatch({
        type: 'PLAY_COLLECTION',
        tracks,
        startIndex,
        startAtSec: initialPos,
        contextLabel: options?.contextLabel,
        shuffle: options?.shuffle,
      });
    },
    [pauseActiveYouTube]
  );

  const playHostedTrack = useCallback(
    (track: AudioTrackSummary, startAtSec?: number | null) => {
      playQueue([track], 0, startAtSec, { contextLabel: track.title });
    },
    [playQueue]
  );

  const playNextInQueue = useCallback((track: AudioTrackSummary) => {
    shouldPlayAfterLoadRef.current = true;
    dispatch({ type: 'PLAY_NEXT', track });
    setNotice(`Playing "${track.title}" next`);
  }, []);

  const enqueueTrack = useCallback((track: AudioTrackSummary) => {
    shouldPlayAfterLoadRef.current = true;
    dispatch({ type: 'ADD_TO_QUEUE', track });
    setNotice(`Added "${track.title}" to queue`);
  }, []);

  const jumpToQueueItem = useCallback(
    (queueItemId: string) => {
      pauseActiveYouTube();
      shouldPlayAfterLoadRef.current = true;
      dispatch({ type: 'JUMP_TO_ITEM', queueItemId });
    },
    [pauseActiveYouTube]
  );

  const moveQueueItemById = useCallback(
    (list: 'user' | 'context', queueItemId: string, direction: 'up' | 'down') => {
      dispatch({ type: 'MOVE_ITEM', list, queueItemId, direction });
    },
    []
  );

  const removeQueueItemById = useCallback((queueItemId: string) => {
    dispatch({ type: 'REMOVE_ITEM', queueItemId });
  }, []);

  const clearUserQueue = useCallback(() => {
    dispatch({ type: 'CLEAR_USER_QUEUE' });
    setNotice('Cleared Next in Queue');
  }, []);

  const clearAllQueue = useCallback(() => {
    audioRef.current?.pause();
    dispatch({ type: 'CLEAR_ALL' });
    setExpanded(false);
    setNotice('Queue cleared');
  }, []);

  const toggleHostedPlayback = useCallback(() => {
    const el = audioRef.current;
    if (!trackRef.current || !el) return;
    if (state.status === 'playing' || state.status === 'buffering' || state.status === 'loading') {
      el.pause();
      shouldPlayAfterLoadRef.current = false;
      dispatch({ type: 'SET_STATUS', status: 'paused' });
      void persistProgress(true);
      return;
    }
    pauseActiveYouTube();
    shouldPlayAfterLoadRef.current = true;
    if (state.status === 'ended') {
      el.currentTime = 0;
      setPositionSec(0);
    }
    void el.play().then(
      () => dispatch({ type: 'SET_STATUS', status: 'playing' }),
      () => dispatch({ type: 'SET_STATUS', status: 'error', error: 'Playback could not start. Tap Retry to try again.' })
    );
  }, [state.status, pauseActiveYouTube, persistProgress]);

  const retryPlayback = useCallback(() => {
    if (!trackRef.current) return;
    shouldPlayAfterLoadRef.current = true;
    const saved = posRef.current;
    dispatch({
      type: 'RESTORE_SESSION',
      currentItem: state.currentItem,
      userQueue: state.userQueue,
      contextQueue: state.contextQueue,
      contextLabel: state.contextLabel,
      positionSec: saved,
    });
  }, [state.currentItem, state.userQueue, state.contextQueue, state.contextLabel]);

  const seekTo = useCallback(
    (sec: number) => {
      const track = trackRef.current;
      const clamped = clampPlaybackPosition(sec, track?.duration_sec ?? Number.MAX_SAFE_INTEGER);
      setPositionSec(clamped);
      if (audioRef.current) {
        try {
          audioRef.current.currentTime = clamped;
        } catch {
          // Ignore seek before metadata ready
        }
      }
      void persistProgress(false);
    },
    [persistProgress]
  );

  const skipHosted = useCallback(
    (deltaSec: number) => {
      seekTo(posRef.current + deltaSec);
    },
    [seekTo]
  );

  const nextTrack = useCallback(() => {
    if (!state.currentItem) return;
    void persistProgress(true, true);
    pauseActiveYouTube();
    shouldPlayAfterLoadRef.current = true;
    dispatch({ type: 'NEXT' });
  }, [state.currentItem, persistProgress, pauseActiveYouTube]);

  const previousTrack = useCallback(() => {
    if (!state.currentItem) return;
    if (posRef.current > 5) {
      seekTo(0);
      return;
    }
    pauseActiveYouTube();
    shouldPlayAfterLoadRef.current = true;
    dispatch({ type: 'PREV' });
  }, [state.currentItem, seekTo, pauseActiveYouTube]);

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
      if (audioRef.current) audioRef.current.volume = mutedRef.current ? 0 : volRef.current;
    }
  }, []);

  const toggleShuffle = useCallback(() => dispatch({ type: 'TOGGLE_SHUFFLE' }), []);
  const cycleRepeat = useCallback(() => dispatch({ type: 'CYCLE_REPEAT' }), []);
  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    if (clamped > 0 && mutedRef.current) setMuted(false);
  }, []);
  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const registerYouTubeController = useCallback((ctrl: YouTubeController | null) => {
    ytControllerRef.current = ctrl;
  }, []);

  const notifyYouTubePlaying = useCallback(() => {
    if (state.status === 'playing' || state.status === 'buffering') {
      audioRef.current?.pause();
      shouldPlayAfterLoadRef.current = false;
      dispatch({ type: 'SET_STATUS', status: 'paused' });
      void persistProgress(true);
      setNotice('Paused hosted audio while video plays.');
    }
    setYtActive('playing');
  }, [state.status, persistProgress]);

  const notifyYouTubePaused = useCallback(() => {
    setYtActive((cur) => (cur === 'playing' ? 'paused' : cur));
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  // Auto-dismiss transient player notices after 3.5s
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice((cur) => (cur === notice ? null : cur)), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Throttled playback_progress persistence (every 10s while playing + unload)
  useEffect(() => {
    if (state.status !== 'playing') return;
    const id = window.setInterval(() => void persistProgress(false), 10_000);
    return () => window.clearInterval(id);
  }, [state.status, persistProgress]);

  useEffect(() => {
    const onUnload = () => void persistProgress(true);
    const onOnline = () => {
      if (state.status === 'error' && trackRef.current) {
        retryPlayback();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('online', onOnline);
    };
  }, [persistProgress, state.status, retryPlayback]);

  // Wind-down sleep timer with smooth 10-second volume fade-out (MED-STU-07)
  useEffect(() => {
    if (!sleepTargetMs) return;
    const id = window.setInterval(() => {
      const remaining = computeRemainingSleepSec(sleepTargetMs, Date.now());
      setSleepRemainingSec(remaining);
      const el = audioRef.current;
      if (el && remaining > 0 && remaining <= 10 && !mutedRef.current) {
        el.volume = Math.max(0, volRef.current * (remaining / 10));
      }
      if (remaining === 0) {
        setSleepTargetMs(null);
        setSleepModeState(0);
        if (el) {
          el.pause();
          el.volume = mutedRef.current ? 0 : volRef.current;
        }
        shouldPlayAfterLoadRef.current = false;
        dispatch({ type: 'SET_STATUS', status: 'paused' });
        setNotice('Sleep timer ended — playback paused gently.');
        void persistProgress(true);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepTargetMs, persistProgress]);

  // Desktop keyboard shortcuts (MED-PLY-09: inactive while typing in inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (!trackRef.current) return;
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        toggleHostedPlayback();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipHosted(15);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipHosted(-15);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'n') {
        nextTrack();
      } else if (e.key.toLowerCase() === 'p') {
        previousTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleHostedPlayback, skipHosted, toggleMute, nextTrack, previousTrack]);

  // OS Lock-screen Media Session API handlers (MED-PLY-08)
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
        // Unsupported browser action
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

  // Legacy-friendly flat queue projection
  const queue = useMemo(() => {
    const prev = state.previousStack.map((e) => e.track);
    const cur = state.currentItem ? [state.currentItem.track] : [];
    const user = state.userQueue.map((e) => e.track);
    const ctx = state.contextQueue.map((e) => e.track);
    return [...prev, ...cur, ...user, ...ctx];
  }, [state.previousStack, state.currentItem, state.userQueue, state.contextQueue]);

  const currentIndex = state.previousStack.length;

  const value = useMemo<MediaFocusValue>(
    () => ({
      focusState,
      playerState: state,
      playbackStatus: state.status,
      playbackError: state.error,
      queue,
      currentIndex,
      currentTrack,
      userQueue: state.userQueue,
      contextQueue: state.contextQueue,
      contextLabel: state.contextLabel,
      shuffle: state.shuffle,
      repeat: state.repeat,
      volume,
      muted,
      positionSec,
      playbackRate,
      sleepMode,
      sleepRemainingSec,
      expanded,
      notice,
      setExpanded,
      playHostedTrack,
      playQueue,
      playNextInQueue,
      enqueueTrack,
      jumpToQueueItem,
      moveQueueItemById,
      removeQueueItemById,
      clearUserQueue,
      clearAllQueue,
      toggleHostedPlayback,
      retryPlayback,
      nextTrack,
      previousTrack,
      seekTo,
      skipHosted,
      setPlaybackRate,
      setSleepTimer,
      toggleShuffle,
      cycleRepeat,
      setVolume,
      toggleMute,
      registerYouTubeController,
      notifyYouTubePlaying,
      notifyYouTubePaused,
      clearNotice,
    }),
    [
      focusState,
      state,
      queue,
      currentIndex,
      currentTrack,
      volume,
      muted,
      positionSec,
      playbackRate,
      sleepMode,
      sleepRemainingSec,
      expanded,
      notice,
      playHostedTrack,
      playQueue,
      playNextInQueue,
      enqueueTrack,
      jumpToQueueItem,
      moveQueueItemById,
      removeQueueItemById,
      clearUserQueue,
      clearAllQueue,
      toggleHostedPlayback,
      retryPlayback,
      nextTrack,
      previousTrack,
      seekTo,
      skipHosted,
      setPlaybackRate,
      setSleepTimer,
      toggleShuffle,
      cycleRepeat,
      setVolume,
      toggleMute,
      registerYouTubeController,
      notifyYouTubePlaying,
      notifyYouTubePaused,
      clearNotice,
    ]
  );

  return (
    <MediaFocusContext.Provider value={value}>
      <PlaybackPositionContext.Provider value={positionSec}>
        <audio
          ref={audioRef}
          preload="none"
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setPositionSec(t);
            if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) {
                try {
                  navigator.mediaSession.setPositionState({
                    duration: dur,
                    playbackRate: rateRef.current,
                    position: Math.min(dur, t),
                  });
                } catch {
                  // Ignore unsupported state updates
                }
              }
            }
          }}
          onLoadedMetadata={(e) => {
            const actual = Math.round(e.currentTarget.duration);
            const id = trackRef.current?.id;
            if (id && Number.isFinite(actual) && actual > 0) {
              dispatch({ type: 'UPDATE_TRACK_DURATION', trackId: id, durationSec: actual });
            }
          }}
          onWaiting={() => dispatch({ type: 'SET_STATUS', status: 'buffering' })}
          onPlaying={() => dispatch({ type: 'SET_STATUS', status: 'playing' })}
          onCanPlay={() => {
            if (state.status === 'buffering' || state.status === 'loading') {
              dispatch({ type: 'SET_STATUS', status: audioRef.current?.paused ? 'paused' : 'playing' });
            }
          }}
          onError={() => {
            dispatch({
              type: 'SET_STATUS',
              status: 'error',
              error: 'Unable to load audio stream. Check your connection and retry.',
            });
          }}
          onEnded={() => {
            if (sleepMode === -1) {
              setSleepModeState(0);
              shouldPlayAfterLoadRef.current = false;
              dispatch({ type: 'SET_STATUS', status: 'paused' });
              void persistProgress(true, true);
            } else {
              void persistProgress(true, true);
              shouldPlayAfterLoadRef.current = true;
              dispatch({ type: 'NEXT', fromEnded: true });
            }
          }}
          className="hidden"
        />
        {children}
      </PlaybackPositionContext.Provider>
    </MediaFocusContext.Provider>
  );
}

export function useMediaFocus(): MediaFocusValue {
  const ctx = useContext(MediaFocusContext);
  if (!ctx) throw new Error('useMediaFocus must be used inside MediaFocusProvider');
  return ctx;
}
