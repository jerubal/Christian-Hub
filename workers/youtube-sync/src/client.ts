import { QuotaTracker } from './quota.js';

export interface YouTubePlaylistItem {
  videoId: string;
  publishedAt: string;
}

export interface YouTubeVideoDetails {
  youtube_video_id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  duration_iso: string;
  view_count: number;
  published_at: string;
  is_embeddable: boolean;
  privacy_status: string;
}

export interface YouTubeApiClient {
  getUploadsPlaylistId(youtubeChannelId: string): Promise<string | null>;
  listPlaylistItems(playlistId: string, pageToken?: string): Promise<{
    items: YouTubePlaylistItem[];
    nextPageToken?: string;
  }>;
  getVideosBatch(videoIds: readonly string[]): Promise<YouTubeVideoDetails[]>;
}

const API_BASE = 'https://www.googleapis.com/youtube/v3';

export class FetchYouTubeApiClient implements YouTubeApiClient {
  constructor(
    private readonly apiKey: string,
    private readonly quota: QuotaTracker
  ) {
    if (!apiKey) {
      throw new Error('YOUTUBE_API_KEY is required for live sync');
    }
  }

  async getUploadsPlaylistId(youtubeChannelId: string): Promise<string | null> {
    this.quota.consume('channels.list');
    const url = new URL(`${API_BASE}/channels`);
    url.searchParams.set('part', 'contentDetails');
    url.searchParams.set('id', youtubeChannelId);
    url.searchParams.set('key', this.apiKey);

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`channels.list failed (${res.status}) for ${youtubeChannelId}`);
    }
    const json = (await res.json()) as {
      items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>;
    };
    return json.items?.[0]?.contentDetails?.relatedPlaylists?.uploads ?? null;
  }

  async listPlaylistItems(
    playlistId: string,
    pageToken?: string
  ): Promise<{ items: YouTubePlaylistItem[]; nextPageToken?: string }> {
    this.quota.consume('playlistItems.list');
    const url = new URL(`${API_BASE}/playlistItems`);
    url.searchParams.set('part', 'contentDetails');
    url.searchParams.set('playlistId', playlistId);
    url.searchParams.set('maxResults', '50');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    url.searchParams.set('key', this.apiKey);

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`playlistItems.list failed (${res.status}) for ${playlistId}`);
    }
    const json = (await res.json()) as {
      items?: Array<{ contentDetails?: { videoId?: string; videoPublishedAt?: string } }>;
      nextPageToken?: string;
    };
    const items: YouTubePlaylistItem[] = (json.items ?? [])
      .map((item) => ({
        videoId: item.contentDetails?.videoId ?? '',
        publishedAt: item.contentDetails?.videoPublishedAt ?? '',
      }))
      .filter((entry) => entry.videoId.length > 0);
    return { items, nextPageToken: json.nextPageToken };
  }

  async getVideosBatch(videoIds: readonly string[]): Promise<YouTubeVideoDetails[]> {
    if (videoIds.length === 0) return [];
    if (videoIds.length > 50) {
      throw new Error('videos.list accepts at most 50 video IDs per call');
    }
    this.quota.consume('videos.list');
    const url = new URL(`${API_BASE}/videos`);
    url.searchParams.set('part', 'snippet,contentDetails,statistics,status');
    url.searchParams.set('id', videoIds.join(','));
    url.searchParams.set('key', this.apiKey);

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`videos.list failed (${res.status})`);
    }
    const json = (await res.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          description?: string;
          publishedAt?: string;
          thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
        };
        contentDetails?: { duration?: string };
        statistics?: { viewCount?: string };
        status?: { embeddable?: boolean; privacyStatus?: string };
      }>;
    };
    return (json.items ?? []).map((item) => ({
      youtube_video_id: item.id,
      title: item.snippet?.title ?? 'Untitled',
      description: item.snippet?.description ?? '',
      thumbnail_url:
        item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url ?? null,
      duration_iso: item.contentDetails?.duration ?? 'PT0S',
      view_count: Number(item.statistics?.viewCount ?? 0),
      published_at: item.snippet?.publishedAt ?? new Date().toISOString(),
      is_embeddable: item.status?.embeddable ?? true,
      privacy_status: item.status?.privacyStatus ?? 'public',
    }));
  }
}
