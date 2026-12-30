import { describe, expect, it } from 'vitest';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  clampPlaybackPosition,
  computeRemainingSleepSec,
  formatViewCount,
  isSafeYouTubeVideoId,
} from '../index';

describe('media helpers', () => {
  it('validates YouTube video IDs strictly to prevent iframe injection', () => {
    expect(isSafeYouTubeVideoId('dQw4w9WgXcQ')).toBe(true);
    expect(isSafeYouTubeVideoId('abc_123-XYZ')).toBe(true);
    expect(isSafeYouTubeVideoId('short')).toBe(false);
    expect(isSafeYouTubeVideoId('dQw4w9WgXcQ?autoplay=1')).toBe(false);
    expect(() => buildYouTubeEmbedUrl('../evil')).toThrow();
  });

  it('builds ToS-compliant embed and watch URLs with optional start offset', () => {
    expect(buildYouTubeEmbedUrl('dQw4w9WgXcQ', 862.9)).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&enablejsapi=1&start=862'
    );
    expect(buildYouTubeWatchUrl('dQw4w9WgXcQ', 45)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45s'
    );
  });

  it('formats view counts and clamps playback positions', () => {
    expect(formatViewCount(850)).toBe('850');
    expect(formatViewCount(1250)).toBe('1.3K');
    expect(formatViewCount(2_000_000)).toBe('2M');
    expect(clampPlaybackPosition(-5, 300)).toBe(0);
    expect(clampPlaybackPosition(450, 300)).toBe(300);
    expect(computeRemainingSleepSec(10_500, 5_000)).toBe(6);
    expect(computeRemainingSleepSec(null, 5_000)).toBe(0);
  });
});
