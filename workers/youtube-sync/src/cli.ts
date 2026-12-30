import { createClient } from '@supabase/supabase-js';
import { FetchYouTubeApiClient, type YouTubeApiClient } from './client.js';
import { QuotaTracker } from './quota.js';
import { runYouTubeSync, type ChannelRecord, type SyncStore, type UpsertVideoRecord } from './sync.js';

function createDryRunClient(quota: QuotaTracker): YouTubeApiClient {
  return {
    async getUploadsPlaylistId(channelId) {
      quota.consume('channels.list');
      return `UU_${channelId}`;
    },
    async listPlaylistItems(playlistId) {
      quota.consume('playlistItems.list');
      return {
        items: [
          { videoId: `${playlistId}_vid_1`, publishedAt: '2026-12-29T12:00:00Z' },
          { videoId: `${playlistId}_short_1`, publishedAt: '2026-12-29T10:00:00Z' },
        ],
      };
    },
    async getVideosBatch(videoIds) {
      quota.consume('videos.list');
      return videoIds.map((id) => ({
        youtube_video_id: id,
        title: id.includes('short') ? 'Morning Scripture Reflection' : 'Sunday Worship & Sermon',
        description: 'Dry-run sample entry',
        thumbnail_url: null,
        duration_iso: id.includes('short') ? 'PT58S' : 'PT42M15S',
        view_count: 1250,
        published_at: '2026-12-29T12:00:00Z',
        is_embeddable: true,
        privacy_status: 'public',
      }));
    },
  };
}

function createDryRunStore(): SyncStore {
  const channels: ChannelRecord[] = Array.from({ length: 5 }, (_, i) => ({
    id: `mock-ch-${i + 1}`,
    youtube_channel_id: `UC_MOCK_${i + 1}`,
    name: `Sample Christian Channel ${i + 1}`,
    uploads_playlist_id: null,
    default_category: i % 2 === 0 ? 'preaching' : 'worship',
  }));
  return {
    async listActiveChannels() {
      return channels;
    },
    async saveUploadsPlaylistId() {},
    async listKnownVideoIdsNeedingRefresh() {
      return [];
    },
    async upsertVideos() {},
    async deactivateMissingVideos() {},
    async markChannelSynced() {},
  };
}

function createSupabaseStore(): SyncStore {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for live sync');
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  return {
    async listActiveChannels() {
      const { data, error } = await supabase
        .from('youtube_channels')
        .select('id, youtube_channel_id, name, uploads_playlist_id, default_category')
        .eq('is_active', true);
      if (error) throw error;
      return (data ?? []) as ChannelRecord[];
    },
    async saveUploadsPlaylistId(channelId, uploadsPlaylistId) {
      const { error } = await supabase
        .from('youtube_channels')
        .update({ uploads_playlist_id: uploadsPlaylistId })
        .eq('id', channelId);
      if (error) throw error;
    },
    async listKnownVideoIdsNeedingRefresh(cutoffIso) {
      const { data, error } = await supabase
        .from('youtube_videos')
        .select('youtube_video_id, channel_id')
        .eq('is_active', true)
        .or(`stats_refreshed_at.is.null,stats_refreshed_at.lt.${cutoffIso}`)
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as Array<{ youtube_video_id: string; channel_id: string }>;
    },
    async upsertVideos(records: UpsertVideoRecord[]) {
      const { error } = await supabase
        .from('youtube_videos')
        .upsert(records, { onConflict: 'youtube_video_id' });
      if (error) throw error;
    },
    async deactivateMissingVideos(youtubeVideoIds) {
      const { error } = await supabase
        .from('youtube_videos')
        .update({ is_active: false })
        .in('youtube_video_id', youtubeVideoIds);
      if (error) throw error;
    },
    async markChannelSynced(channelId, failed) {
      if (failed) {
        const { data } = await supabase
          .from('youtube_channels')
          .select('sync_error_count')
          .eq('id', channelId)
          .single();
        await supabase
          .from('youtube_channels')
          .update({ sync_error_count: (data?.sync_error_count ?? 0) + 1 })
          .eq('id', channelId);
        return;
      }
      await supabase
        .from('youtube_channels')
        .update({ last_synced_at: new Date().toISOString(), sync_error_count: 0 })
        .eq('id', channelId);
    },
  };
}

async function persistSyncTelemetry(result: {
  channels_checked: number;
  videos_upserted: number;
  videos_deactivated: number;
  quota: { used_units: number; max_units: number };
}, errorMessage: string | null): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    await supabase.from('youtube_sync_runs').insert({
      mode: 'live',
      channels_checked: result.channels_checked,
      videos_upserted: result.videos_upserted,
      videos_deactivated: result.videos_deactivated,
      quota_used: result.quota.used_units,
      quota_limit: result.quota.max_units,
      error_message: errorMessage,
    });
  } catch {
    // Non-fatal if migration 0007 has not been applied yet
  }
}

async function main() {
  const isDryRun = process.argv.includes('--dry-run');
  const maxUnits = Number(process.env.YOUTUBE_SYNC_MAX_DAILY_UNITS ?? 8000);
  const quota = new QuotaTracker(maxUnits);

  const client = isDryRun
    ? createDryRunClient(quota)
    : new FetchYouTubeApiClient(process.env.YOUTUBE_API_KEY ?? '', quota);
  const store = isDryRun ? createDryRunStore() : createSupabaseStore();

  try {
    const result = await runYouTubeSync(client, store, quota);
    if (!isDryRun) {
      await persistSyncTelemetry(result, null);
    }
    console.log(JSON.stringify({ mode: isDryRun ? 'dry-run' : 'live', ...result }, null, 2));
  } catch (err) {
    if (!isDryRun) {
      await persistSyncTelemetry(
        {
          channels_checked: 0,
          videos_upserted: 0,
          videos_deactivated: 0,
          quota: quota.getSummary(),
        },
        err instanceof Error ? err.message : String(err)
      );
    }
    throw err;
  }
}

main().catch((err) => {
  console.error('[youtube-sync] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
