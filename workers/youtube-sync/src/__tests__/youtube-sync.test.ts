import { describe, expect, it } from 'vitest';
import type { YouTubeApiClient } from '../client.js';
import { chunkArray, classifyVideoCategory, parseIso8601Duration } from '../parser.js';
import { QuotaTracker } from '../quota.js';
import { runYouTubeSync, type ChannelRecord, type SyncStore, type UpsertVideoRecord } from '../sync.js';

describe('youtube-sync helpers', () => {
  it('parses ISO 8601 durations accurately', () => {
    expect(parseIso8601Duration('PT58S')).toBe(58);
    expect(parseIso8601Duration('PT14M22S')).toBe(862);
    expect(parseIso8601Duration('PT1H02M03S')).toBe(3723);
  });

  it('classifies short clips <= 90s and worship/preaching feeds', () => {
    expect(classifyVideoCategory(75, 'preaching', 'Daily Encouragement')).toBe('short_clip');
    expect(classifyVideoCategory(300, 'daily_fresh', 'Evening Worship Session')).toBe('worship');
    expect(classifyVideoCategory(2400, 'preaching', 'Gospel of John')).toBe('preaching');
  });

  it('forbids search.list in QuotaTracker', () => {
    const quota = new QuotaTracker();
    expect(() => quota.consume('search.list')).toThrow(/FORBIDDEN/);
  });

  it('batches 50 videos per videos.list call', () => {
    const chunks = chunkArray(Array.from({ length: 120 }, (_, i) => i), 50);
    expect(chunks.map((c) => c.length)).toEqual([50, 50, 20]);
  });
});

describe('runYouTubeSync quota & pruning', () => {
  it('syncs 50 channels well below 10% daily free quota and deactivates missing videos', async () => {
    const channels: ChannelRecord[] = Array.from({ length: 50 }, (_, i) => ({
      id: `ch-${i}`,
      youtube_channel_id: `UC_${i}`,
      name: `Channel ${i}`,
      uploads_playlist_id: `UU_${i}`,
      default_category: 'preaching',
    }));
    const upserted: UpsertVideoRecord[] = [];
    const deactivated: string[] = [];

    const quota = new QuotaTracker(8000);
    const client: YouTubeApiClient = {
      async getUploadsPlaylistId() {
        quota.consume('channels.list');
        return 'UU_fallback';
      },
      async listPlaylistItems(playlistId) {
        quota.consume('playlistItems.list');
        return { items: [{ videoId: `vid_${playlistId}`, publishedAt: '2026-12-29T00:00:00Z' }] };
      },
      async getVideosBatch(ids) {
        quota.consume('videos.list');
        return ids
          .filter((id) => id !== 'stale_deleted_vid')
          .map((id) => ({
            youtube_video_id: id,
            title: 'Teaching on Grace',
            description: '',
            thumbnail_url: null,
            duration_iso: 'PT35M00S',
            view_count: 400,
            published_at: '2026-12-29T00:00:00Z',
            is_embeddable: true,
            privacy_status: 'public',
          }));
      },
    };

    const store: SyncStore = {
      async listActiveChannels() {
        return channels;
      },
      async saveUploadsPlaylistId() {},
      async listKnownVideoIdsNeedingRefresh() {
        return [{ youtube_video_id: 'stale_deleted_vid', channel_id: 'ch-0' }];
      },
      async upsertVideos(records) {
        upserted.push(...records);
      },
      async deactivateMissingVideos(ids) {
        deactivated.push(...ids);
      },
      async markChannelSynced() {},
    };

    const result = await runYouTubeSync(client, store, quota);
    expect(result.channels_checked).toBe(50);
    expect(result.videos_upserted).toBe(50);
    expect(deactivated).toEqual(['stale_deleted_vid']);
    // 50 playlistItems.list + 2 videos.list batches (51 IDs) = 52 units (< 1% of 10,000!)
    expect(result.quota.used_units).toBe(52);
    expect(result.quota.percent_of_free_tier).toBeLessThan(1);
    expect(upserted.length).toBe(50);
  });
});
