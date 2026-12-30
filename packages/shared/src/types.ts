export type UserRole = 'guest' | 'member' | 'moderator' | 'admin';
export type SanctionType = 'mute' | 'ban';
export type LicenseType = 'public_domain' | 'creative_commons' | 'publisher_licensed';
export type RoomType = 'public' | 'private_group';
export type NoteTemplate = 'sermon' | 'prayer' | 'soap' | 'free';
export type PrayerStatus = 'active' | 'answered';
export type NoteRefType = 'bible_verse' | 'audio_ts' | 'youtube_ts' | 'book_quote';
export type ChatCardType = 'bible_verse' | 'audio_ts' | 'youtube_video' | 'book_quote';
export type ThemeMode = 'light' | 'dark' | 'sepia';

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  request_id: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  page: {
    next_cursor: string | null;
    has_more: boolean;
  };
  request_id: string;
}

export interface ChatMessagePublic {
  id: string;
  room_id: string;
  author_id: string | null;
  author_display: string;
  author_avatar: string | null;
  is_anonymous: boolean;
  is_mine: boolean;
  body: string;
  card_type: ChatCardType | null;
  card_payload: Record<string, unknown> | null;
  prayer_count: number;
  has_prayed: boolean;
  edited_at: string | null;
  created_at: string;
}

export interface AudioScriptureRef {
  osis_range: string;
  label: string;
  start_sec?: number | null;
}

export interface AudioTrackSummary {
  id: string;
  title: string;
  speaker_or_artist: string;
  category: string;
  duration_sec: number;
  stream_url: string;
  artwork_url?: string | null;
  creator_id?: string | null;
  series_id?: string | null;
  series_position?: number | null;
  language?: string;
  description?: string;
  published_at?: string | null;
  file_size_bytes?: number | null;
  license_type?: LicenseType;
  attribution?: string;
  topics?: string[];
  scripture_refs?: AudioScriptureRef[];
  source_kind?: 'builtin' | 'r2';
}

export interface YouTubeVideoSummary {
  id: string;
  youtube_video_id: string;
  title: string;
  channel_name: string;
  category: 'daily_fresh' | 'worship' | 'preaching' | 'short_clip';
  duration_sec: number;
  view_count: number;
  published_at: string;
  thumbnail_url?: string | null;
}
