import type {
  AudioBookmarkRecord,
  AudioTrackSummary,
  CreatorSummary,
  PlaylistRecord,
  SeriesSummary,
  TopicSummary,
} from '@christian-hub/shared';
import { localDb } from '../../../lib/db';
import { supabase } from '../../../lib/supabase';
import {
  BUILTIN_AUDIO_TRACKS,
  BUILTIN_CREATORS,
  BUILTIN_PLAYLISTS,
  BUILTIN_SERIES,
  BUILTIN_TOPICS,
} from './builtin-audio';

export interface MediaCatalog {
  tracks: AudioTrackSummary[];
  curatedPlaylists: PlaylistRecord[];
  creators: CreatorSummary[];
  series: SeriesSummary[];
  topics: TopicSummary[];
  source: 'supabase' | 'builtin';
}

export async function loadMediaCatalog(): Promise<MediaCatalog> {
  if (supabase) {
    const [trackRes, plRes, crRes, serRes, topRes] = await Promise.all([
      supabase
        .from('audio_tracks')
        .select('id, title, speaker_or_artist, category, duration_sec, r2_object_key, artwork_key, creator_id, series_id, series_position, language, description, published_at, file_size_bytes, license_type, attribution')
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(200),
      supabase
        .from('playlists')
        .select('id, title, description, updated_at, playlist_tracks(track_id, position)')
        .eq('is_curated', true),
      supabase.from('creators').select('id, name, bio, ministry, image_key'),
      supabase.from('series').select('id, creator_id, title, description, cover_key').eq('is_published', true),
      supabase.from('topics').select('id, slug, name, description'),
    ]);

    const cdnBase = (import.meta.env.VITE_R2_PUBLIC_CDN_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
    if (!trackRes.error && (trackRes.data?.length ?? 0) > 0 && cdnBase) {
      const tracks: AudioTrackSummary[] = trackRes.data!.map((row) => ({
        id: String(row.id),
        title: String(row.title),
        speaker_or_artist: String(row.speaker_or_artist),
        category: String(row.category),
        duration_sec: Number(row.duration_sec),
        stream_url: `${cdnBase}/${String(row.r2_object_key)}`,
        artwork_url: row.artwork_key ? `${cdnBase}/${String(row.artwork_key)}` : '/artwork/evening-reflection.jpg',
        creator_id: row.creator_id ? String(row.creator_id) : null,
        series_id: row.series_id ? String(row.series_id) : null,
        series_position: row.series_position ? Number(row.series_position) : null,
        language: row.language ? String(row.language) : 'en',
        description: row.description ? String(row.description) : '',
        published_at: row.published_at ? String(row.published_at) : null,
        file_size_bytes: row.file_size_bytes ? Number(row.file_size_bytes) : null,
        license_type: row.license_type,
        attribution: row.attribution ? String(row.attribution) : '',
        source_kind: 'r2',
      }));

      const curatedPlaylists: PlaylistRecord[] = (plRes.data ?? []).map((pl) => {
        const pt = ((pl.playlist_tracks ?? []) as Array<{ track_id: string; position: number }>).sort(
          (a, b) => a.position - b.position
        );
        return {
          id: String(pl.id),
          title: String(pl.title),
          description: String(pl.description ?? ''),
          is_curated: true,
          track_ids: pt.map((p) => p.track_id),
          updated_at: String(pl.updated_at),
        };
      });

      const creators: CreatorSummary[] = (crRes.data ?? []).map((c) => ({
        id: String(c.id),
        name: String(c.name),
        bio: String(c.bio ?? ''),
        ministry: String(c.ministry ?? ''),
        image_url: c.image_key ? `${cdnBase}/${String(c.image_key)}` : null,
      }));

      const series: SeriesSummary[] = (serRes.data ?? []).map((s) => ({
        id: String(s.id),
        creator_id: String(s.creator_id ?? ''),
        title: String(s.title),
        description: String(s.description ?? ''),
        cover_url: s.cover_key ? `${cdnBase}/${String(s.cover_key)}` : null,
        track_ids: tracks
          .filter((t) => t.series_id === String(s.id))
          .sort((a, b) => (a.series_position ?? 0) - (b.series_position ?? 0))
          .map((t) => t.id),
      }));

      const topics: TopicSummary[] = (topRes.data ?? []).map((tp) => ({
        id: String(tp.id),
        slug: String(tp.slug),
        name: String(tp.name),
        description: String(tp.description ?? ''),
      }));

      return { tracks, curatedPlaylists, creators, series, topics, source: 'supabase' };
    }
  }

  return {
    tracks: BUILTIN_AUDIO_TRACKS,
    curatedPlaylists: BUILTIN_PLAYLISTS,
    creators: BUILTIN_CREATORS,
    series: BUILTIN_SERIES,
    topics: BUILTIN_TOPICS,
    source: 'builtin',
  };
}

// ----------------------------------------------------------------------------
// Playback Progress (BUG-02: Read back newest position across devices!)
// ----------------------------------------------------------------------------
export interface StoredPlaybackProgress {
  track_id: string;
  position_sec: number;
  playback_rate: number;
  completed?: boolean;
  updated_at: string;
}

const PROGRESS_KEY = 'chub-playback-progress';

export function readLocalProgressMap(): Record<string, StoredPlaybackProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredPlaybackProgress>) : {};
  } catch {
    return {};
  }
}

export async function loadMergedPlaybackProgress(
  userId?: string | null
): Promise<Record<string, StoredPlaybackProgress>> {
  const local = readLocalProgressMap();
  if (supabase && userId) {
    const { data, error } = await supabase
      .from('playback_progress')
      .select('track_id, position_sec, playback_rate, completed, updated_at')
      .eq('user_id', userId);
    if (!error && data) {
      for (const row of data) {
        const tid = String(row.track_id);
        const remoteTs = Date.parse(String(row.updated_at));
        const localTs = local[tid] ? Date.parse(local[tid]!.updated_at) : 0;
        if (remoteTs >= localTs) {
          local[tid] = {
            track_id: tid,
            position_sec: Number(row.position_sec ?? 0),
            playback_rate: Number(row.playback_rate ?? 1),
            completed: Boolean(row.completed),
            updated_at: String(row.updated_at),
          };
        }
      }
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(local));
      } catch {
        // Ignore storage errors
      }
    }
  }
  return local;
}

// ----------------------------------------------------------------------------
// Safe offline download revocation (BUG-03: never prune beyond 100-item cap!)
// ----------------------------------------------------------------------------
export async function cleanupRevokedDownloadsByServer(): Promise<number> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;
  const rows = await localDb.audio_offline.toArray();
  const uuidIds = rows.map((r) => r.track_id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (uuidIds.length === 0) return 0;

  const { data, error } = await supabase.rpc('check_audio_availability', {
    p_track_ids: uuidIds,
  });
  if (error || !data) return 0;

  const explicitlyRevoked = (data as Array<{ track_id: string; is_published: boolean }>)
    .filter((r) => r.is_published === false)
    .map((r) => r.track_id);

  if (explicitlyRevoked.length > 0) {
    await localDb.audio_offline.bulkDelete(explicitlyRevoked);
  }
  return explicitlyRevoked.length;
}

// ----------------------------------------------------------------------------
// Personal Playlists (BUG-07 transactional RPC + BUG-08 rename/description)
// ----------------------------------------------------------------------------
const LOCAL_PLAYLISTS_KEY = 'chub-personal-playlists';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export async function savePersonalPlaylistTx(
  record: PlaylistRecord,
  userId?: string | null
): Promise<{ playlist: PlaylistRecord; error: string | null }> {
  const updated: PlaylistRecord = { ...record, updated_at: new Date().toISOString() };
  const local = readJson<PlaylistRecord[]>(LOCAL_PLAYLISTS_KEY, []);
  const idx = local.findIndex((p) => p.id === updated.id);
  if (idx >= 0) local[idx] = updated;
  else local.unshift(updated);
  writeJson(LOCAL_PLAYLISTS_KEY, local);

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(updated.id)) {
    const uuidTracks = updated.track_ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    const { error } = await supabase.rpc('save_playlist_tracks_tx', {
      p_playlist_id: updated.id,
      p_title: updated.title,
      p_description: updated.description,
      p_track_ids: uuidTracks,
    });
    if (error) return { playlist: updated, error: error.message };
  }
  return { playlist: updated, error: null };
}

export function restoreDeletedPlaylistLocal(pl: PlaylistRecord): PlaylistRecord[] {
  const local = readJson<PlaylistRecord[]>(LOCAL_PLAYLISTS_KEY, []);
  if (local.some((item) => item.id === pl.id)) return local;
  const next = [pl, ...local];
  writeJson(LOCAL_PLAYLISTS_KEY, next);
  return next;
}

// ----------------------------------------------------------------------------
// Likes, Saved Collections, Follows, History, Recent Searches, Prefs, Reports
// ----------------------------------------------------------------------------
const LIKES_KEY = 'chub-media-liked-tracks';
const SAVED_ITEMS_KEY = 'chub-media-saved-items';
const FOLLOWS_KEY = 'chub-media-followed-creators';
const HISTORY_KEY = 'chub-media-history';
const SEARCHES_KEY = 'chub-media-recent-searches';
const BOOKMARKS_KEY = 'chub-media-audio-bookmarks';
const PREFS_KEY = 'chub-media-prefs';
const VIDEO_WATCH_LATER_KEY = 'chub-video-watch-later';
const VIDEO_RECENTS_KEY = 'chub-video-recents';

export interface HistoryItem {
  track_id: string;
  played_at: string;
  seconds_heard: number;
}

export interface MediaPrefs {
  dataSaver: boolean;
  wifiOnly: boolean;
  privateSession: boolean;
}

export const MEDIA_LIBRARY_CHANGED = 'chub:media-library-changed';
function emitLibraryChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(MEDIA_LIBRARY_CHANGED));
}

export function getLikedTrackIds(): string[] {
  return readJson<string[]>(LIKES_KEY, []);
}

export async function toggleLikedTrack(trackId: string, userId?: string | null): Promise<boolean> {
  const list = getLikedTrackIds();
  const liked = !list.includes(trackId);
  const next = liked ? [trackId, ...list] : list.filter((id) => id !== trackId);
  writeJson(LIKES_KEY, next);
  emitLibraryChanged();

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(trackId)) {
    if (liked) {
      await supabase.from('liked_tracks').upsert({ user_id: userId, track_id: trackId });
    } else {
      await supabase.from('liked_tracks').delete().eq('user_id', userId).eq('track_id', trackId);
    }
  }
  return liked;
}

export function getSavedCollectionIds(kind: 'playlist' | 'series'): string[] {
  const map = readJson<{ playlist: string[]; series: string[] }>(SAVED_ITEMS_KEY, {
    playlist: [],
    series: [],
  });
  return map[kind] ?? [];
}

export async function toggleSavedCollection(
  kind: 'playlist' | 'series',
  itemId: string,
  userId?: string | null
): Promise<boolean> {
  const map = readJson<{ playlist: string[]; series: string[] }>(SAVED_ITEMS_KEY, {
    playlist: [],
    series: [],
  });
  const list = map[kind] ?? [];
  const saved = !list.includes(itemId);
  map[kind] = saved ? [itemId, ...list] : list.filter((id) => id !== itemId);
  writeJson(SAVED_ITEMS_KEY, map);
  emitLibraryChanged();

  if (supabase && userId) {
    if (saved) {
      await supabase.from('saved_items').upsert({ user_id: userId, item_type: kind, item_id: itemId });
    } else {
      await supabase
        .from('saved_items')
        .delete()
        .eq('user_id', userId)
        .eq('item_type', kind)
        .eq('item_id', itemId);
    }
  }
  return saved;
}

export function getFollowedCreatorIds(): string[] {
  return readJson<string[]>(FOLLOWS_KEY, []);
}

export async function toggleFollowCreator(creatorId: string, userId?: string | null): Promise<boolean> {
  const list = getFollowedCreatorIds();
  const following = !list.includes(creatorId);
  const next = following ? [creatorId, ...list] : list.filter((id) => id !== creatorId);
  writeJson(FOLLOWS_KEY, next);
  emitLibraryChanged();

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(creatorId)) {
    if (following) {
      await supabase.from('creator_follows').upsert({ user_id: userId, creator_id: creatorId });
    } else {
      await supabase.from('creator_follows').delete().eq('user_id', userId).eq('creator_id', creatorId);
    }
  }
  return following;
}

export function getMediaPrefs(): MediaPrefs {
  return readJson<MediaPrefs>(PREFS_KEY, {
    dataSaver: false,
    wifiOnly: false,
    privateSession: false,
  });
}

export function saveMediaPrefs(prefs: MediaPrefs): void {
  writeJson(PREFS_KEY, prefs);
  emitLibraryChanged();
}

export function getListeningHistory(): HistoryItem[] {
  return readJson<HistoryItem[]>(HISTORY_KEY, []);
}

export async function recordListeningHistory(
  trackId: string,
  secondsHeard: number,
  userId?: string | null
): Promise<void> {
  if (getMediaPrefs().privateSession) return;
  const list = getListeningHistory().filter((h) => h.track_id !== trackId);
  const entry: HistoryItem = {
    track_id: trackId,
    played_at: new Date().toISOString(),
    seconds_heard: Math.max(0, Math.round(secondsHeard)),
  };
  writeJson(HISTORY_KEY, [entry, ...list].slice(0, 100));
  emitLibraryChanged();

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(trackId)) {
    await supabase.from('listening_history').insert({
      user_id: userId,
      track_id: trackId,
      seconds_heard: entry.seconds_heard,
    });
  }
}

export async function clearListeningHistory(userId?: string | null): Promise<void> {
  writeJson(HISTORY_KEY, []);
  emitLibraryChanged();
  if (supabase && userId) {
    await supabase.rpc('delete_listening_history');
  }
}

export function getRecentSearches(): string[] {
  return readJson<string[]>(SEARCHES_KEY, []);
}

export function pushRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return getRecentSearches();
  const next = [clean, ...getRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
  writeJson(SEARCHES_KEY, next);
  return next;
}

export function clearRecentSearches(): void {
  writeJson(SEARCHES_KEY, []);
}

export function getAudioBookmarks(trackId?: string): AudioBookmarkRecord[] {
  const all = readJson<AudioBookmarkRecord[]>(BOOKMARKS_KEY, []);
  return trackId ? all.filter((b) => b.track_id === trackId) : all;
}

export function addAudioBookmark(input: {
  track_id: string;
  position_sec: number;
  note_text: string;
}): AudioBookmarkRecord {
  const record: AudioBookmarkRecord = {
    id: crypto.randomUUID(),
    track_id: input.track_id,
    position_sec: Math.max(0, Math.round(input.position_sec)),
    note_text: input.note_text.trim().slice(0, 1000),
    created_at: new Date().toISOString(),
  };
  writeJson(BOOKMARKS_KEY, [record, ...getAudioBookmarks()]);
  emitLibraryChanged();
  return record;
}

export function removeAudioBookmark(id: string): void {
  writeJson(BOOKMARKS_KEY, getAudioBookmarks().filter((b) => b.id !== id));
  emitLibraryChanged();
}

export function getVideoWatchLater(): string[] {
  return readJson<string[]>(VIDEO_WATCH_LATER_KEY, []);
}

export function toggleVideoWatchLater(videoId: string): boolean {
  const list = getVideoWatchLater();
  const saved = !list.includes(videoId);
  writeJson(VIDEO_WATCH_LATER_KEY, saved ? [videoId, ...list] : list.filter((id) => id !== videoId));
  return saved;
}

export function getVideoRecents(): string[] {
  return readJson<string[]>(VIDEO_RECENTS_KEY, []);
}

export function recordVideoRecent(videoId: string): void {
  const next = [videoId, ...getVideoRecents().filter((id) => id !== videoId)].slice(0, 20);
  writeJson(VIDEO_RECENTS_KEY, next);
}

export async function submitContentReport(input: {
  targetType: 'audio_track' | 'series' | 'playlist' | 'video';
  targetId: string;
  reasonCode: 'rights' | 'audio_issue' | 'doctrine' | 'inappropriate' | 'other';
  notes: string;
  userId?: string | null;
}): Promise<{ error: string | null }> {
  if (supabase && input.userId) {
    const { error } = await supabase.from('content_reports').insert({
      reporter_id: input.userId,
      target_type: input.targetType,
      target_id: input.targetId,
      reason_code: input.reasonCode,
      notes: input.notes.trim(),
    });
    return { error: error ? error.message : null };
  }
  return { error: null };
}
