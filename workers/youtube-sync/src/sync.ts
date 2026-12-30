import type { YouTubeApiClient } from './client.js';
import { chunkArray, classifyVideoCategory, parseIso8601Duration } from './parser.js';
import type { QuotaTracker } from './quota.js';

export interface ChannelRecord {
  id: string;
  youtube_channel_id: string;
  name: string;
  uploads_playlist_id: string | null;
  default_category: string;
}

export interface UpsertVideoRecord {
  youtube_video_id: string;
  channel_id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  duration_sec: number;
  view_count: number;
  category: string;
  published_at: string;
  stats_refreshed_at: string;
  is_active: boolean;
  is_embeddable: boolean;
}

export interface SyncStore {
  listActiveChannels(): Promise<ChannelRecord[]>;
  saveUploadsPlaylistId(channelId: string, uploadsPlaylistId: string): Promise<void>;
  listKnownVideoIdsNeedingRefresh(cutoffIso: string): Promise<Array<{ youtube_video_id: string; channel_id: string }>>;
  upsertVideos(records: UpsertVideoRecord[]): Promise<void>;
  deactivateMissingVideos(youtubeVideoIds: string[]): Promise<void>;
  markChannelSynced(channelId: string, error?: boolean): Promise<void>;
}

export interface SyncResult {
  channels_checked: number;
  videos_upserted: number;
  videos_deactivated: number;
  quota: ReturnType<QuotaTracker['getSummary']>;
}

export async function runYouTubeSync(
  client: YouTubeApiClient,
  store: SyncStore,
  quota: QuotaTracker,
  options: { refreshDays?: number; now?: Date } = {}
): Promise<SyncResult> {
  const now = options.now ?? new Date();
  const refreshDays = options.refreshDays ?? 1;
  const refreshCutoff = new Date(now.getTime() - refreshDays * 86_400_000).toISOString();

  const channels = await store.listActiveChannels();
  const channelById = new Map<string, ChannelRecord>();
  const videoToChannel = new Map<string, string>();

  for (const channel of channels) {
    channelById.set(channel.id, channel);
    try {
      let uploadsId = channel.uploads_playlist_id;
      if (!uploadsId) {
        uploadsId = await client.getUploadsPlaylistId(channel.youtube_channel_id);
        if (!uploadsId) {
          await store.markChannelSynced(channel.id, true);
          continue;
        }
        await store.saveUploadsPlaylistId(channel.id, uploadsId);
      }

      const page = await client.listPlaylistItems(uploadsId);
      for (const item of page.items) {
        videoToChannel.set(item.videoId, channel.id);
      }
      await store.markChannelSynced(channel.id, false);
    } catch {
      await store.markChannelSynced(channel.id, true);
    }
  }

  // Include active videos due for periodic refresh (supports 30-day Developer Policy compliance)
  const staleVideos = await store.listKnownVideoIdsNeedingRefresh(refreshCutoff);
  for (const entry of staleVideos) {
    if (!videoToChannel.has(entry.youtube_video_id)) {
      videoToChannel.set(entry.youtube_video_id, entry.channel_id);
    }
  }

  const allIds = Array.from(videoToChannel.keys());
  const batches = chunkArray(allIds, 50);
  const upserts: UpsertVideoRecord[] = [];
  const returnedIds = new Set<string>();
  const nowIso = now.toISOString();

  for (const batch of batches) {
    const details = await client.getVideosBatch(batch);
    for (const video of details) {
      returnedIds.add(video.youtube_video_id);
      const channelId = videoToChannel.get(video.youtube_video_id);
      if (!channelId) continue;
      const channel = channelById.get(channelId);
      const durationSec = parseIso8601Duration(video.duration_iso);
      const isPublicActive = video.privacy_status === 'public' && video.is_embeddable;

      upserts.push({
        youtube_video_id: video.youtube_video_id,
        channel_id: channelId,
        title: video.title,
        description: video.description,
        thumbnail_url: video.thumbnail_url,
        duration_sec: durationSec,
        view_count: video.view_count,
        category: classifyVideoCategory(durationSec, channel?.default_category ?? 'daily_fresh', video.title),
        published_at: video.published_at,
        stats_refreshed_at: nowIso,
        is_active: isPublicActive,
        is_embeddable: video.is_embeddable,
      });
    }
  }

  if (upserts.length > 0) {
    await store.upsertVideos(upserts);
  }

  const missingIds = allIds.filter((id) => !returnedIds.has(id));
  if (missingIds.length > 0) {
    await store.deactivateMissingVideos(missingIds);
  }

  return {
    channels_checked: channels.length,
    videos_upserted: upserts.length,
    videos_deactivated: missingIds.length,
    quota: quota.getSummary(),
  };
}
