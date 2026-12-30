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
  track: AudioTrackSummary,
  options?: {
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number | null) => void;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!track.stream_url) {
    return { ok: false, error: 'This track has no downloadable audio stream yet.' };
  }
  try {
    const res = await fetch(track.stream_url, { signal: options?.signal });
    if (!res.ok) return { ok: false, error: `Download failed (${res.status})` };

    const totalHeader = res.headers.get('content-length');
    const totalBytes = totalHeader ? Number(totalHeader) : null;
    let blob: Blob;

    if (res.body && options?.onProgress) {
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          options.onProgress(loaded, totalBytes);
        }
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') ?? 'audio/mpeg' });
    } else {
      blob = await res.blob();
    }

    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (est.quota && est.usage !== undefined && est.usage + blob.size > est.quota) {
        return { ok: false, error: 'Not enough device storage space remaining.' };
      }
    }

    await localDb.audio_offline.put({
      track_id: track.id,
      blob,
      cached_at: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Download cancelled.' };
    }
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

export async function removeCollectionOfflineAudio(trackIds: readonly string[]): Promise<void> {
  if (trackIds.length > 0) {
    await localDb.audio_offline.bulkDelete([...trackIds]);
  }
}
