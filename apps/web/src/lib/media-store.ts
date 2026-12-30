import type {
  AudioTrackSummary,
  PlaylistRecord,
  VideoTimestampChip,
  YouTubeVideoSummary,
} from '@christian-hub/shared';
import { localDb } from './db';
import { supabase } from './supabase';

export const SAMPLE_AUDIO_TRACKS: AudioTrackSummary[] = [
  {
    id: 'demo-sermon-1',
    title: 'Abiding Peace in Anxious Seasons',
    speaker_or_artist: 'Sample Teaching (Demo Preview)',
    category: 'sermon',
    duration_sec: 1840,
    stream_url: '',
  },
  {
    id: 'demo-worship-1',
    title: 'Morning Psalm Reflection',
    speaker_or_artist: 'Sample Devotional (Demo Preview)',
    category: 'worship',
    duration_sec: 420,
    stream_url: '',
  },
  {
    id: 'demo-sermon-2',
    title: 'Walking Through John 3',
    speaker_or_artist: 'Sample Teaching (Demo Preview)',
    category: 'sermon',
    duration_sec: 2130,
    stream_url: '',
  },
];

export const SAMPLE_CURATED_PLAYLISTS: PlaylistRecord[] = [
  {
    id: 'curated-morning',
    title: 'Morning Devotion',
    description: 'Start the day anchored in Scripture and quiet prayer.',
    is_curated: true,
    track_ids: ['demo-worship-1', 'demo-sermon-1'],
    updated_at: '2026-12-30T00:00:00Z',
  },
  {
    id: 'curated-study',
    title: 'Gospel Foundations',
    description: 'Core teachings from the Gospel of John.',
    is_curated: true,
    track_ids: ['demo-sermon-2', 'demo-sermon-1'],
    updated_at: '2026-12-30T00:00:00Z',
  },
];

/**
 * Sample feed metadata for previewing the Media Hub before running the
 * scheduled YouTube sync worker against live Supabase credentials.
 */
export const SAMPLE_YOUTUBE_VIDEOS: YouTubeVideoSummary[] = [
  {
    id: 'sample-vid-1',
    youtube_video_id: 'aqz-KE-bpKQ',
    title: 'Sample Embed Preview — Sunday Preaching Layout',
    channel_name: 'Demo Channel (Run YouTube Sync Worker)',
    category: 'daily_fresh',
    duration_sec: 596,
    view_count: 14200,
    published_at: '2026-12-29T08:00:00Z',
    thumbnail_url: null,
  },
  {
    id: 'sample-vid-2',
    youtube_video_id: 'M7lc1UVf-VE',
    title: 'Sample Worship & Official IFrame API Check',
    channel_name: 'Demo Worship Channel',
    category: 'worship',
    duration_sec: 1380,
    view_count: 89300,
    published_at: '2026-12-27T18:00:00Z',
    thumbnail_url: null,
  },
  {
    id: 'sample-vid-3',
    youtube_video_id: 'YE7VzlLtp-4',
    title: 'Short Devotional Clip (<= 90s Demo)',
    channel_name: 'Demo Shorts Feed',
    category: 'short_clip',
    duration_sec: 60,
    view_count: 25400,
    published_at: '2026-12-30T06:00:00Z',
    thumbnail_url: null,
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
  if (supabase) {
    const [trackRes, plRes] = await Promise.all([
      supabase
        .from('audio_tracks')
        .select('id, title, speaker_or_artist, category, duration_sec, r2_object_key, artwork_key')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('playlists')
        .select('id, title, description, updated_at, playlist_tracks(track_id, position)')
        .eq('is_curated', true),
    ]);

    const cdnBase = (import.meta.env.VITE_R2_PUBLIC_CDN_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
    if (!trackRes.error && (trackRes.data?.length ?? 0) > 0) {
      const tracks: AudioTrackSummary[] = trackRes.data!.map((row) => ({
        id: String(row.id),
        title: String(row.title),
        speaker_or_artist: String(row.speaker_or_artist),
        category: String(row.category),
        duration_sec: Number(row.duration_sec),
        stream_url: cdnBase ? `${cdnBase}/${String(row.r2_object_key)}` : '',
        artwork_url: cdnBase && row.artwork_key ? `${cdnBase}/${String(row.artwork_key)}` : null,
      }));
      const curated: PlaylistRecord[] = (plRes.data ?? []).map((pl) => {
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
      return { tracks, curated, isSampleData: false };
    }
  }

  return {
    tracks: SAMPLE_AUDIO_TRACKS,
    curated: SAMPLE_CURATED_PLAYLISTS,
    isSampleData: true,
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
  const updated: PlaylistRecord = { ...record, updated_at: new Date().toISOString() };
  const local = readLocalPlaylists();
  const idx = local.findIndex((p) => p.id === updated.id);
  if (idx >= 0) local[idx] = updated;
  else local.unshift(updated);
  writeLocalPlaylists(local);

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(updated.id)) {
    await supabase.from('playlists').upsert({
      id: updated.id,
      owner_id: userId,
      is_curated: false,
      title: updated.title,
      description: updated.description,
    });
    await supabase.from('playlist_tracks').delete().eq('playlist_id', updated.id);
    const uuidTracks = updated.track_ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (uuidTracks.length > 0) {
      await supabase.from('playlist_tracks').insert(
        uuidTracks.map((track_id, position) => ({ playlist_id: updated.id, track_id, position }))
      );
    }
  }
  return updated;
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
    const { data } = await supabase
      .from('youtube_videos')
      .select('embed_error_count')
      .eq('id', videoId)
      .maybeSingle();
    if (data) {
      await supabase
        .from('youtube_videos')
        .update({ embed_error_count: Number(data.embed_error_count ?? 0) + 1 })
        .eq('id', videoId);
    }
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

  // Mirror summary into notes_cache so Sprint 4 Notebook picks it up immediately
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

  // Also link canonical youtube_ts reference chips cleanly if not yet saved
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
