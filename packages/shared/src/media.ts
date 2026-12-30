import type { AudioTrackSummary } from './types';

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** 0 = off, positive = minutes, -1 = end of track */
export const SLEEP_TIMER_OPTIONS = [0, 15, 30, 60, -1] as const;
export type SleepTimerOption = (typeof SLEEP_TIMER_OPTIONS)[number];

export const YOUTUBE_FEEDS = ['daily_fresh', 'most_watched', 'worship', 'short_clip'] as const;
export type YouTubeFeedKey = (typeof YOUTUBE_FEEDS)[number];

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'ended' | 'error';
export type RepeatMode = 'off' | 'all' | 'one';

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export function isSafeYouTubeVideoId(videoId: string): boolean {
  return YOUTUBE_ID_PATTERN.test(videoId.trim());
}

/**
 * Builds a ToS-compliant YouTube IFrame embed URL (ADR-0003).
 * Never strips audio or hides player chrome.
 */
export function buildYouTubeEmbedUrl(videoId: string, startSec = 0): string {
  const cleanId = videoId.trim();
  if (!isSafeYouTubeVideoId(cleanId)) {
    throw new Error(`Invalid YouTube video ID: ${videoId}`);
  }
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
    enablejsapi: '1',
  });
  if (Number.isFinite(startSec) && startSec >= 1) {
    params.set('start', String(Math.floor(startSec)));
  }
  return `https://www.youtube.com/embed/${cleanId}?${params.toString()}`;
}

export function buildYouTubeWatchUrl(videoId: string, startSec = 0): string {
  const cleanId = videoId.trim();
  if (!isSafeYouTubeVideoId(cleanId)) {
    return 'https://www.youtube.com';
  }
  const base = `https://www.youtube.com/watch?v=${cleanId}`;
  return startSec >= 1 ? `${base}&t=${Math.floor(startSec)}s` : base;
}

export function formatViewCount(views: number): string {
  if (!Number.isFinite(views) || views < 0) return '0';
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.floor(views));
}

export function clampPlaybackPosition(positionSec: number, durationSec: number): number {
  if (!Number.isFinite(positionSec) || positionSec < 0) return 0;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return positionSec;
  return Math.min(durationSec, positionSec);
}

export function computeRemainingSleepSec(targetEpochMs: number | null, nowMs = Date.now()): number {
  if (!targetEpochMs) return 0;
  return Math.max(0, Math.ceil((targetEpochMs - nowMs) / 1000));
}

export function formatTimeRemaining(positionSec: number, durationSec: number): string {
  const left = Math.max(0, Math.round(durationSec - positionSec));
  if (left >= 3600) {
    const h = Math.floor(left / 3600);
    const m = Math.floor((left % 3600) / 60);
    return `${h}h ${m}m left`;
  }
  const m = Math.floor(left / 60);
  const s = left % 60;
  return m > 0 ? `${m}m left` : `${s}s left`;
}

export function computeTotalDurationSec(tracks: readonly Pick<AudioTrackSummary, 'duration_sec'>[]): number {
  return tracks.reduce((sum, t) => sum + Math.max(0, Math.round(t.duration_sec || 0)), 0);
}

export function formatTotalDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0 min';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h} hr ${m} min`;
  return `${Math.max(1, m)} min`;
}

export function getTimeOfDayGreeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Reorders an ID list strictly by item ID — fixes BUG-04 (never relies on filtered indexes).
 */
export function reorderById(ids: readonly string[], itemId: string, direction: 'up' | 'down'): string[] {
  const idx = ids.indexOf(itemId);
  if (idx < 0) return [...ids];
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= ids.length) return [...ids];
  const copy = [...ids];
  const [moved] = copy.splice(idx, 1);
  if (moved === undefined) return [...ids];
  copy.splice(targetIdx, 0, moved);
  return copy;
}

export interface PlaylistRecord {
  id: string;
  title: string;
  description: string;
  is_curated: boolean;
  track_ids: string[];
  updated_at: string;
  owner_id?: string | null;
  artwork_url?: string | null;
  pinned?: boolean;
}

export interface ResolvedPlaylist extends PlaylistRecord {
  tracks: AudioTrackSummary[];
}

export interface CreatorSummary {
  id: string;
  name: string;
  bio: string;
  ministry: string;
  image_url?: string | null;
}

export interface SeriesSummary {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  cover_url?: string | null;
  track_ids: string[];
}

export interface TopicSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
}

export interface AudioBookmarkRecord {
  id: string;
  track_id: string;
  position_sec: number;
  note_text: string;
  note_id?: string | null;
  created_at: string;
}

export interface VideoTimestampChip {
  id: string;
  seconds: number;
  label: string;
}

export interface MediaSearchFilters {
  query: string;
  type?: 'all' | 'sermon' | 'worship' | 'devotion' | 'creator' | 'series' | 'playlist';
  creatorId?: string;
  language?: string;
  topic?: string;
  duration?: 'all' | 'short' | 'medium' | 'long';
  downloadedOnly?: boolean;
  downloadedIds?: ReadonlySet<string>;
}

export interface MediaSearchResults {
  topResult:
    | { kind: 'track'; item: AudioTrackSummary }
    | { kind: 'creator'; item: CreatorSummary }
    | { kind: 'series'; item: SeriesSummary }
    | { kind: 'playlist'; item: PlaylistRecord }
    | null;
  tracks: AudioTrackSummary[];
  creators: CreatorSummary[];
  series: SeriesSummary[];
  playlists: PlaylistRecord[];
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        if (i + 1 < a.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
          i += 2;
          j += 2;
        } else {
          i += 1;
          j += 1;
        }
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

function tokenMatchesFuzzy(haystack: string, token: string): boolean {
  if (!token) return true;
  if (haystack.includes(token)) return true;
  // Tolerate 1-character typo on Latin/Ge'ez words >= 4 chars (MED-SRC-02)
  if (token.length < 4) return false;
  const words = haystack.split(/[\s,.;:!?()\-/'"]+/u);
  return words.some((w) => w.length >= 3 && editDistanceAtMostOne(w, token));
}

function normalizeQuery(text: string): string {
  return text.normalize('NFC').toLowerCase().trim();
}

export function searchMediaCatalog(
  catalog: {
    tracks: readonly AudioTrackSummary[];
    creators: readonly CreatorSummary[];
    series: readonly SeriesSummary[];
    playlists: readonly PlaylistRecord[];
  },
  filters: MediaSearchFilters
): MediaSearchResults {
  const q = normalizeQuery(filters.query);
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const type = filters.type ?? 'all';

  const matchesText = (fields: Array<string | undefined | null>) => {
    if (tokens.length === 0) return true;
    const hay = normalizeQuery(fields.filter(Boolean).join(' '));
    return tokens.every((tok) => tokenMatchesFuzzy(hay, tok));
  };

  const trackMatches =
    type === 'all' || type === 'sermon' || type === 'worship' || type === 'devotion'
      ? catalog.tracks.filter((tr) => {
          if (type !== 'all' && tr.category !== type) return false;
          if (filters.creatorId && tr.creator_id !== filters.creatorId) return false;
          if (filters.language && filters.language !== 'all' && (tr.language ?? 'en') !== filters.language) {
            return false;
          }
          if (
            filters.topic &&
            filters.topic !== 'all' &&
            !(tr.topics ?? []).some((tp) => tp.toLowerCase() === filters.topic!.toLowerCase())
          ) {
            return false;
          }
          if (filters.duration === 'short' && tr.duration_sec > 600) return false;
          if (filters.duration === 'medium' && (tr.duration_sec <= 600 || tr.duration_sec > 1200)) return false;
          if (filters.duration === 'long' && tr.duration_sec <= 1200) return false;
          if (filters.downloadedOnly && !filters.downloadedIds?.has(tr.id)) return false;

          const scriptureText = (tr.scripture_refs ?? []).map((r) => `${r.label} ${r.osis_range}`).join(' ');
          return matchesText([
            tr.title,
            tr.speaker_or_artist,
            tr.description,
            (tr.topics ?? []).join(' '),
            scriptureText,
          ]);
        })
      : [];

  const creatorMatches =
    (type === 'all' || type === 'creator') && !filters.downloadedOnly
      ? catalog.creators.filter((c) => matchesText([c.name, c.bio, c.ministry]))
      : [];

  const seriesMatches =
    (type === 'all' || type === 'series') && !filters.downloadedOnly
      ? catalog.series.filter((s) => {
          if (filters.creatorId && s.creator_id !== filters.creatorId) return false;
          return matchesText([s.title, s.description]);
        })
      : [];

  const playlistMatches =
    (type === 'all' || type === 'playlist') && !filters.downloadedOnly
      ? catalog.playlists.filter((p) => matchesText([p.title, p.description]))
      : [];

  let topResult: MediaSearchResults['topResult'] = null;
  if (tokens.length > 0) {
    if (trackMatches[0] && normalizeQuery(trackMatches[0].title).includes(q)) {
      topResult = { kind: 'track', item: trackMatches[0] };
    } else if (creatorMatches[0] && normalizeQuery(creatorMatches[0].name).includes(q)) {
      topResult = { kind: 'creator', item: creatorMatches[0] };
    } else if (seriesMatches[0]) {
      topResult = { kind: 'series', item: seriesMatches[0] };
    } else if (trackMatches[0]) {
      topResult = { kind: 'track', item: trackMatches[0] };
    } else if (playlistMatches[0]) {
      topResult = { kind: 'playlist', item: playlistMatches[0] };
    } else if (creatorMatches[0]) {
      topResult = { kind: 'creator', item: creatorMatches[0] };
    }
  }

  return {
    topResult,
    tracks: trackMatches,
    creators: creatorMatches,
    series: seriesMatches,
    playlists: playlistMatches,
  };
}
