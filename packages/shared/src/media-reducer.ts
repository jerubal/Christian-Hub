import type { PlaybackStatus, RepeatMode } from './media';
import type { AudioTrackSummary } from './types';

export interface QueueEntry {
  queueItemId: string;
  track: AudioTrackSummary;
  source: 'user' | 'context';
}

export interface MediaPlayerState {
  currentItem: QueueEntry | null;
  /** Manually added items ("Next in Queue", played before contextQueue) */
  userQueue: QueueEntry[];
  /** Remaining collection tracks ("Next From" the active playlist/series/catalog) */
  contextQueue: QueueEntry[];
  /** Played history items within this session for Previous navigation */
  previousStack: QueueEntry[];
  contextLabel: string;
  shuffle: boolean;
  repeat: RepeatMode;
  status: PlaybackStatus;
  error: string | null;
  /** Incremented whenever the active audio element MUST load/reload currentItem (fixes BUG-05) */
  loadSeq: number;
  /** Requested start time for the next loadSeq */
  pendingSeekSec: number | null;
}

export const INITIAL_PLAYER_STATE: MediaPlayerState = {
  currentItem: null,
  userQueue: [],
  contextQueue: [],
  previousStack: [],
  contextLabel: 'All Audio',
  shuffle: false,
  repeat: 'off',
  status: 'idle',
  error: null,
  loadSeq: 0,
  pendingSeekSec: null,
};

let seqCounter = 0;
export function makeQueueItemId(trackId: string): string {
  seqCounter += 1;
  return `${trackId}::${seqCounter}`;
}

export type MediaPlayerAction =
  | {
      type: 'PLAY_COLLECTION';
      tracks: readonly AudioTrackSummary[];
      startIndex?: number;
      startAtSec?: number | null;
      contextLabel?: string;
      shuffle?: boolean;
      makeItemId?: (trackId: string) => string;
    }
  | {
      type: 'PLAY_NEXT';
      track: AudioTrackSummary;
      makeItemId?: (trackId: string) => string;
    }
  | {
      type: 'ADD_TO_QUEUE';
      track: AudioTrackSummary;
      makeItemId?: (trackId: string) => string;
    }
  | {
      type: 'JUMP_TO_ITEM';
      queueItemId: string;
    }
  | {
      type: 'MOVE_ITEM';
      list: 'user' | 'context';
      queueItemId: string;
      direction: 'up' | 'down';
    }
  | {
      type: 'REMOVE_ITEM';
      queueItemId: string;
    }
  | { type: 'CLEAR_USER_QUEUE' }
  | { type: 'CLEAR_ALL' }
  | { type: 'NEXT'; fromEnded?: boolean }
  | { type: 'PREV' }
  | { type: 'TOGGLE_SHUFFLE' }
  | { type: 'CYCLE_REPEAT' }
  | { type: 'SET_STATUS'; status: PlaybackStatus; error?: string | null }
  | { type: 'UPDATE_TRACK_DURATION'; trackId: string; durationSec: number }
  | {
      type: 'RESTORE_SESSION';
      currentItem: QueueEntry | null;
      userQueue: QueueEntry[];
      contextQueue: QueueEntry[];
      contextLabel?: string;
      positionSec?: number;
    };

function reorderQueueEntriesById(
  entries: readonly QueueEntry[],
  queueItemId: string,
  direction: 'up' | 'down'
): QueueEntry[] {
  const idx = entries.findIndex((e) => e.queueItemId === queueItemId);
  if (idx < 0) return [...entries];
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= entries.length) return [...entries];
  const copy = [...entries];
  const [moved] = copy.splice(idx, 1);
  if (!moved) return [...entries];
  copy.splice(target, 0, moved);
  return copy;
}

function advanceNext(state: MediaPlayerState, fromEnded: boolean): MediaPlayerState {
  if (!state.currentItem) return state;

  // Repeat One replays current track from 0 on track end (MED-PLY-06)
  if (fromEnded && state.repeat === 'one') {
    return {
      ...state,
      status: 'playing',
      error: null,
      loadSeq: state.loadSeq + 1,
      pendingSeekSec: 0,
    };
  }

  // User-queued items ("Play next" / "Add to queue") always play before Next From collection (MED-QUE-01, AT-04)
  if (state.userQueue.length > 0) {
    const [next, ...rest] = state.userQueue;
    return {
      ...state,
      previousStack: [...state.previousStack.slice(-24), state.currentItem],
      currentItem: next!,
      userQueue: rest,
      status: 'loading',
      error: null,
      loadSeq: state.loadSeq + 1,
      pendingSeekSec: 0,
    };
  }

  if (state.contextQueue.length > 0) {
    const pickIdx = state.shuffle
      ? Math.floor(Math.random() * state.contextQueue.length)
      : 0;
    const next = state.contextQueue[pickIdx]!;
    const rest = state.contextQueue.filter((_, i) => i !== pickIdx);
    return {
      ...state,
      previousStack: [...state.previousStack.slice(-24), state.currentItem],
      currentItem: next,
      contextQueue: rest,
      status: 'loading',
      error: null,
      loadSeq: state.loadSeq + 1,
      pendingSeekSec: 0,
    };
  }

  // End of queue: cycle if repeat === 'all', otherwise STOP cleanly (MED-QUE-05)
  if (state.repeat === 'all') {
    const allPlayed = [...state.previousStack, state.currentItem];
    const [first, ...rest] = allPlayed;
    if (first) {
      return {
        ...state,
        previousStack: [],
        currentItem: first,
        contextQueue: rest,
        status: 'loading',
        error: null,
        loadSeq: state.loadSeq + 1,
        pendingSeekSec: 0,
      };
    }
  }

  return {
    ...state,
    status: 'ended',
    error: null,
  };
}

/**
 * Pure, side-effect-free audio queue & player state reducer (SRS §8.2).
 * Fixes BUG-04 (reorder by item ID) and BUG-05 (removing current track forces loadSeq++).
 */
export function mediaPlayerReducer(
  state: MediaPlayerState,
  action: MediaPlayerAction
): MediaPlayerState {
  switch (action.type) {
    case 'PLAY_COLLECTION': {
      if (action.tracks.length === 0) return state;
      const idGen = action.makeItemId ?? makeQueueItemId;
      const startIndex = Math.max(0, Math.min(action.tracks.length - 1, action.startIndex ?? 0));
      const entries: QueueEntry[] = action.tracks.map((track) => ({
        queueItemId: idGen(track.id),
        track,
        source: 'context',
      }));
      const current = entries[startIndex]!;
      const before = entries.slice(0, startIndex);
      const after = entries.slice(startIndex + 1);
      return {
        ...state,
        previousStack: before.slice(-24),
        currentItem: current,
        contextQueue: after,
        contextLabel: action.contextLabel ?? 'Audio',
        shuffle: action.shuffle ?? state.shuffle,
        status: 'loading',
        error: null,
        loadSeq: state.loadSeq + 1,
        pendingSeekSec: action.startAtSec ?? 0,
      };
    }

    case 'PLAY_NEXT': {
      const idGen = action.makeItemId ?? makeQueueItemId;
      const entry: QueueEntry = { queueItemId: idGen(action.track.id), track: action.track, source: 'user' };
      if (!state.currentItem) {
        return {
          ...state,
          currentItem: entry,
          status: 'loading',
          error: null,
          loadSeq: state.loadSeq + 1,
          pendingSeekSec: 0,
        };
      }
      return {
        ...state,
        userQueue: [entry, ...state.userQueue],
      };
    }

    case 'ADD_TO_QUEUE': {
      const idGen = action.makeItemId ?? makeQueueItemId;
      const entry: QueueEntry = { queueItemId: idGen(action.track.id), track: action.track, source: 'user' };
      if (!state.currentItem) {
        return {
          ...state,
          currentItem: entry,
          status: 'loading',
          error: null,
          loadSeq: state.loadSeq + 1,
          pendingSeekSec: 0,
        };
      }
      return {
        ...state,
        userQueue: [...state.userQueue, entry],
      };
    }

    case 'JUMP_TO_ITEM': {
      const inUser = state.userQueue.findIndex((e) => e.queueItemId === action.queueItemId);
      if (inUser >= 0) {
        const target = state.userQueue[inUser]!;
        return {
          ...state,
          previousStack: state.currentItem ? [...state.previousStack.slice(-24), state.currentItem] : state.previousStack,
          currentItem: target,
          userQueue: state.userQueue.slice(inUser + 1),
          status: 'loading',
          error: null,
          loadSeq: state.loadSeq + 1,
          pendingSeekSec: 0,
        };
      }
      const inCtx = state.contextQueue.findIndex((e) => e.queueItemId === action.queueItemId);
      if (inCtx >= 0) {
        const target = state.contextQueue[inCtx]!;
        const skipped = state.contextQueue.slice(0, inCtx);
        return {
          ...state,
          previousStack: [
            ...state.previousStack,
            ...(state.currentItem ? [state.currentItem] : []),
            ...skipped,
          ].slice(-24),
          currentItem: target,
          contextQueue: state.contextQueue.slice(inCtx + 1),
          status: 'loading',
          error: null,
          loadSeq: state.loadSeq + 1,
          pendingSeekSec: 0,
        };
      }
      return state;
    }

    case 'MOVE_ITEM': {
      if (action.list === 'user') {
        return {
          ...state,
          userQueue: reorderQueueEntriesById(state.userQueue, action.queueItemId, action.direction),
        };
      }
      return {
        ...state,
        contextQueue: reorderQueueEntriesById(state.contextQueue, action.queueItemId, action.direction),
      };
    }

    case 'REMOVE_ITEM': {
      // BUG-05 fix: if removing the active track — even while PAUSED — immediately load replacement!
      if (state.currentItem?.queueItemId === action.queueItemId) {
        const nextEntry = state.userQueue[0] ?? state.contextQueue[0] ?? null;
        if (!nextEntry) {
          return {
            ...state,
            currentItem: null,
            status: 'idle',
            error: null,
            loadSeq: state.loadSeq + 1,
            pendingSeekSec: null,
          };
        }
        const nextUser = state.userQueue[0] ? state.userQueue.slice(1) : state.userQueue;
        const nextCtx = state.userQueue[0] ? state.contextQueue : state.contextQueue.slice(1);
        const keepPaused = state.status === 'paused' || state.status === 'idle' || state.status === 'ended';
        return {
          ...state,
          currentItem: nextEntry,
          userQueue: nextUser,
          contextQueue: nextCtx,
          status: keepPaused ? 'paused' : 'loading',
          error: null,
          loadSeq: state.loadSeq + 1,
          pendingSeekSec: 0,
        };
      }
      return {
        ...state,
        userQueue: state.userQueue.filter((e) => e.queueItemId !== action.queueItemId),
        contextQueue: state.contextQueue.filter((e) => e.queueItemId !== action.queueItemId),
      };
    }

    case 'CLEAR_USER_QUEUE':
      return { ...state, userQueue: [] };

    case 'CLEAR_ALL':
      return {
        ...INITIAL_PLAYER_STATE,
        shuffle: state.shuffle,
        repeat: state.repeat,
        loadSeq: state.loadSeq + 1,
      };

    case 'NEXT':
      return advanceNext(state, Boolean(action.fromEnded));

    case 'PREV': {
      if (state.previousStack.length === 0) return state;
      const prev = state.previousStack[state.previousStack.length - 1]!;
      return {
        ...state,
        previousStack: state.previousStack.slice(0, -1),
        contextQueue: state.currentItem ? [state.currentItem, ...state.contextQueue] : state.contextQueue,
        currentItem: prev,
        status: 'loading',
        error: null,
        loadSeq: state.loadSeq + 1,
        pendingSeekSec: 0,
      };
    }

    case 'TOGGLE_SHUFFLE':
      return { ...state, shuffle: !state.shuffle };

    case 'CYCLE_REPEAT': {
      const next: RepeatMode = state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off';
      return { ...state, repeat: next };
    }

    case 'SET_STATUS':
      return {
        ...state,
        status: action.status,
        error: action.error !== undefined ? action.error : action.status === 'error' ? state.error : null,
      };

    case 'UPDATE_TRACK_DURATION': {
      const updateEntry = (entry: QueueEntry): QueueEntry =>
        entry.track.id === action.trackId
          ? { ...entry, track: { ...entry.track, duration_sec: action.durationSec } }
          : entry;
      return {
        ...state,
        currentItem: state.currentItem ? updateEntry(state.currentItem) : null,
        userQueue: state.userQueue.map(updateEntry),
        contextQueue: state.contextQueue.map(updateEntry),
        previousStack: state.previousStack.map(updateEntry),
      };
    }

    case 'RESTORE_SESSION': {
      if (!action.currentItem) return state;
      return {
        ...state,
        currentItem: action.currentItem,
        userQueue: action.userQueue,
        contextQueue: action.contextQueue,
        contextLabel: action.contextLabel ?? state.contextLabel,
        // MED-QUE-04: never autoplay on reload!
        status: 'paused',
        error: null,
        loadSeq: state.loadSeq + 1,
        pendingSeekSec: action.positionSec ?? 0,
      };
    }
  }
}
