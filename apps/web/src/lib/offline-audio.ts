import type { AudioTrackSummary } from '@christian-hub/shared';
import { localDb } from './db';

export async function listOfflineAudioTrackIds(): Promise<string[]> {
  const rows = await localDb.audio_offline.toArray();
  return rows.map((r) => r.track_id);
}

export async function getOfflineAudioUsageBytes(): Promise<{
  usedBytes: number;
  quotaBytes: number | null;
  trackCount: number;
}> {
  const rows = await localDb.audio_offline.toArray();
  const usedBytes = rows.reduce((sum, r) => sum + (r.blob?.size ?? 0), 0);
  let quotaBytes: number | null = null;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
    }
  } catch {
    // Unsupported browser API
  }
  return { usedBytes, quotaBytes, trackCount: rows.length };
}

export async function downloadTrackOffline(
  track: AudioTrackSummary
): Promise<{ ok: boolean; error?: string }> {
  if (!track.stream_url) {
    return {
      ok: false,
      error: 'Demo tracks have no hosted R2 audio stream URL yet. Connect Cloudflare R2 to enable real offline audio downloads.',
    };
  }
  try {
    const res = await fetch(track.stream_url);
    if (!res.ok) return { ok: false, error: `Download failed (${res.status})` };
    const blob = await res.blob();

    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (est.quota && est.usage !== undefined && est.usage + blob.size > est.quota) {
        return { ok: false, error: 'Not enough device storage quota remaining.' };
      }
    }

    await localDb.audio_offline.put({
      track_id: track.id,
      blob,
      cached_at: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to download track offline.',
    };
  }
}

export async function removeOfflineAudio(trackId: string): Promise<void> {
  await localDb.audio_offline.delete(trackId);
}

export async function clearAllOfflineAudio(): Promise<void> {
  await localDb.audio_offline.clear();
}

export async function cleanupRevokedOfflineAudio(activePublishedTrackIds: readonly string[]): Promise<number> {
  const allowed = new Set(activePublishedTrackIds);
  const rows = await localDb.audio_offline.toArray();
  const revoked = rows.filter((r) => !allowed.has(r.track_id)).map((r) => r.track_id);
  if (revoked.length > 0) {
    await localDb.audio_offline.bulkDelete(revoked);
  }
  return revoked.length;
}
