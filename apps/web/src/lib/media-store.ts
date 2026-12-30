import type {
  AudioTrackSummary,
  PlaylistRecord,
  VideoTimestampChip,
  YouTubeVideoSummary,
} from '@christian-hub/shared';
import { BUILTIN_AUDIO_TRACKS, BUILTIN_PLAYLISTS } from '../features/media/data/builtin-audio';
import { loadMediaCatalog, savePersonalPlaylistTx } from '../features/media/data/media-repository';
import { localDb } from './db';
import { supabase } from './supabase';

export { BUILTIN_AUDIO_TRACKS, BUILTIN_PLAYLISTS };

/**
 * Sample feed metadata for previewing the Watch tab before running the
 * scheduled YouTube sync worker against live Supabase credentials.
 */
export const SAMPLE_YOUTUBE_VIDEOS: YouTubeVideoSummary[] = [
  {
    id: 'sample-vid-1',
    youtube_video_id: 'aqz-KE-bpKQ',
    title: 'Sunday Preaching — Preview Video',
    channel_name: 'Guest Pulpit',
    category: 'daily_fresh',
    duration_sec: 596,
    view_count: 14200,
    published_at: '2026-12-29T08:00:00Z',
    thumbnail_url: '/artwork/evening-reflection.jpg',
  },
  {
    id: 'sample-vid-2',
    youtube_video_id: 'M7lc1UVf-VE',
    title: 'Evening Worship Session — Preview Video',
    channel_name: 'Worship Collective',
    category: 'worship',
    duration_sec: 1380,
    view_count: 89300,
    published_at: '2026-12-27T18:00:00Z',
    thumbnail_url: '/artwork/quiet-dawn-worship.jpg',
  },
  {
    id: 'sample-vid-3',
    youtube_video_id: 'YE7VzlLtp-4',
    title: 'Short Devotional Clip',
    channel_name: 'Daily Devotion Shorts',
    category: 'short_clip',
    duration_sec: 60,
    view_count: 25400,
    published_at: '2026-12-30T06:00:00Z',
    thumbnail_url: '/artwork/evening-reflection.jpg',
  },
];

const LOCAL_PLAYLISTS_KEY = 'chub-personal-playlists';

function readLocalPlaylists(): PlaylistRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYLISTS_KEY);
    return raw ? (JSON.parse(raw) as PlaylistRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPlaylists(list: PlaylistRecord[]): void {
  try {
    localStorage.setItem(LOCAL_PLAYLISTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

export async function loadAudioCatalog(): Promise<{
  tracks: AudioTrackSummary[];
  curated: PlaylistRecord[];
  isSampleData: boolean;
}> {
  const cat = await loadMediaCatalog();
  return {
    tracks: cat.tracks,
    curated: cat.curatedPlaylists,
    isSampleData: cat.source === 'builtin',
  };
}

export async function loadPersonalPlaylists(userId?: string | null): Promise<PlaylistRecord[]> {
  if (supabase && userId) {
    const { data, error } = await supabase
      .from('playlists')
      .select('id, title, description, updated_at, playlist_tracks(track_id, position)')
      .eq('owner_id', userId)
      .eq('is_curated', false)
      .order('updated_at', { ascending: false });

    if (!error && data) {
      return data.map((pl) => {
        const pt = ((pl.playlist_tracks ?? []) as Array<{ track_id: string; position: number }>).sort(
          (a, b) => a.position - b.position
        );
        return {
          id: String(pl.id),
          title: String(pl.title),
          description: String(pl.description ?? ''),
          is_curated: false,
          track_ids: pt.map((p) => p.track_id),
          updated_at: String(pl.updated_at),
        };
      });
    }
  }
  return readLocalPlaylists();
}

export async function savePersonalPlaylist(
  record: PlaylistRecord,
  userId?: string | null
): Promise<PlaylistRecord> {
  const res = await savePersonalPlaylistTx(record, userId);
  return res.playlist;
}

export async function deletePersonalPlaylist(id: string, userId?: string | null): Promise<void> {
  writeLocalPlaylists(readLocalPlaylists().filter((p) => p.id !== id));
  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(id)) {
    await supabase.from('playlists').delete().eq('id', id).eq('owner_id', userId);
  }
}

export async function loadYouTubeCatalog(): Promise<{
  videos: YouTubeVideoSummary[];
  isSampleData: boolean;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('youtube_videos')
      .select(
        'id, youtube_video_id, title, category, duration_sec, view_count, published_at, thumbnail_url, youtube_channels(name)'
      )
      .eq('is_active', true)
      .eq('hidden_by_admin', false)
      .order('published_at', { ascending: false })
      .limit(100);

    if (!error && (data?.length ?? 0) > 0) {
      return {
        videos: data!.map((row) => {
          const ch = row.youtube_channels as { name?: string } | null;
          return {
            id: String(row.id),
            youtube_video_id: String(row.youtube_video_id),
            title: String(row.title),
            channel_name: ch?.name ?? 'Curated Channel',
            category:
              row.category === 'worship' ||
              row.category === 'preaching' ||
              row.category === 'short_clip'
                ? row.category
                : 'daily_fresh',
            duration_sec: Number(row.duration_sec),
            view_count: Number(row.view_count),
            published_at: String(row.published_at),
            thumbnail_url: row.thumbnail_url ? String(row.thumbnail_url) : null,
          };
        }),
        isSampleData: false,
      };
    }
  }

  return { videos: SAMPLE_YOUTUBE_VIDEOS, isSampleData: true };
}

export async function loadVideoById(id: string): Promise<YouTubeVideoSummary | null> {
  const { videos } = await loadYouTubeCatalog();
  return videos.find((v) => v.id === id || v.youtube_video_id === id) ?? null;
}

export async function reportEmbedFailure(videoId: string): Promise<void> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(videoId)) return;
  try {
    await supabase.rpc('report_video_embed_error', { p_video_id: videoId });
  } catch {
    // Non-fatal telemetry failure
  }
}

export interface VideoSermonNote {
  id: string;
  title: string;
  body: string;
  timestamps: VideoTimestampChip[];
  updated_at: string;
}

function sermonNoteKey(videoId: string): string {
  return `sermon-note:${videoId}`;
}

export async function loadVideoSermonNote(video: YouTubeVideoSummary): Promise<VideoSermonNote> {
  const meta = await localDb.meta.get(sermonNoteKey(video.id));
  if (meta) {
    try {
      return JSON.parse(meta.value) as VideoSermonNote;
    } catch {
      // Fallback to fresh note
    }
  }
  return {
    id: crypto.randomUUID(),
    title: `Notes: ${video.title}`,
    body: '',
    timestamps: [],
    updated_at: new Date().toISOString(),
  };
}

export async function saveVideoSermonNote(
  videoId: string,
  note: VideoSermonNote
): Promise<void> {
  const updated: VideoSermonNote = { ...note, updated_at: new Date().toISOString() };
  await localDb.meta.put({ key: sermonNoteKey(videoId), value: JSON.stringify(updated) });

  await localDb.notes_cache.put({
    id: updated.id,
    template: 'sermon',
    title: updated.title,
    content_text: updated.body,
    is_encrypted: false,
    prayer_status: null,
    answered_at: null,
    version: 1,
    created_at: updated.updated_at,
    updated_at: updated.updated_at,
    deleted_at: null,
    pending_sync: true,
  });

  const existingRefs = await localDb.note_references.where('note_id').equals(updated.id).toArray();
  const knownSec = new Set(existingRefs.map((r) => `${r.ref_type}:${r.position_sec}`));
  for (const chip of updated.timestamps) {
    const key = `youtube_ts:${chip.seconds}`;
    if (!knownSec.has(key)) {
      await localDb.note_references.put({
        id: chip.id,
        note_id: updated.id,
        ref_type: 'youtube_ts',
        target_id: videoId,
        position_sec: chip.seconds,
        created_at: updated.updated_at,
        pending_sync: true,
      });
    }
  }
}
