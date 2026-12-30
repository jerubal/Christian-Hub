import { isValidOsisRange } from './osis';

export function buildBibleLink(translationCode: string, osisRange: string): string {
  if (!isValidOsisRange(osisRange)) {
    throw new Error(`Invalid OSIS range: ${osisRange}`);
  }
  const code = encodeURIComponent(translationCode.trim().toUpperCase());
  const osis = encodeURIComponent(osisRange.trim().toUpperCase());
  return `/bible/${code}/${osis}`;
}

export function buildAudioLink(trackId: string, positionSec?: number): string {
  const base = `/audio/${encodeURIComponent(trackId)}`;
  if (positionSec === undefined || positionSec < 0) return base;
  return `${base}?t=${Math.floor(positionSec)}`;
}

export function buildVideoLink(videoId: string, positionSec?: number): string {
  const base = `/video/${encodeURIComponent(videoId)}`;
  if (positionSec === undefined || positionSec < 0) return base;
  return `${base}?t=${Math.floor(positionSec)}`;
}

export function buildLibraryLink(bookId: string, page?: number): string {
  const base = `/library/${encodeURIComponent(bookId)}`;
  if (page === undefined || page < 1) return base;
  return `${base}?page=${Math.floor(page)}`;
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
