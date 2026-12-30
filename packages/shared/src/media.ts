import type { AudioTrackSummary } from './types';

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** 0 = off, positive = minutes, -1 = end of track */
export const SLEEP_TIMER_OPTIONS = [0, 15, 30, 60, -1] as const;
export type SleepTimerOption = (typeof SLEEP_TIMER_OPTIONS)[number];

export const YOUTUBE_FEEDS = ['daily_fresh', 'most_watched', 'worship', 'short_clip'] as const;
export type YouTubeFeedKey = (typeof YOUTUBE_FEEDS)[number];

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

export interface PlaylistRecord {
  id: string;
  title: string;
  description: string;
  is_curated: boolean;
  track_ids: string[];
  updated_at: string;
}

export interface ResolvedPlaylist extends PlaylistRecord {
  tracks: AudioTrackSummary[];
}

export interface VideoTimestampChip {
  id: string;
  seconds: number;
  label: string;
}
