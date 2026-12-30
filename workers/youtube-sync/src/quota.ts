export type YouTubeOperation = 'channels.list' | 'playlistItems.list' | 'videos.list';

const OPERATION_COSTS: Readonly<Record<YouTubeOperation, number>> = {
  'channels.list': 1,
  'playlistItems.list': 1,
  'videos.list': 1,
};

export const YOUTUBE_FREE_DAILY_QUOTA = 10_000;

export class QuotaTracker {
  private used = 0;
  private readonly breakdown: Record<YouTubeOperation, number> = {
    'channels.list': 0,
    'playlistItems.list': 0,
    'videos.list': 0,
  };

  constructor(private readonly maxUnits = 8_000) {}

  consume(operation: string, calls = 1): void {
    if (operation === 'search.list') {
      throw new Error(
        'FORBIDDEN: search.list (100 units/call) is prohibited by ADR-0003. Use playlistItems.list + videos.list instead.'
      );
    }
    const costPerCall = OPERATION_COSTS[operation as YouTubeOperation];
    if (!costPerCall) {
      throw new Error(`Unsupported YouTube API operation: ${operation}`);
    }
    const delta = costPerCall * calls;
    if (this.used + delta > this.maxUnits) {
      throw new Error(
        `YouTube quota ceiling exceeded (${this.used + delta} > ${this.maxUnits} units). Aborting sync safely.`
      );
    }
    this.used += delta;
    this.breakdown[operation as YouTubeOperation] += delta;
  }

  getUsedUnits(): number {
    return this.used;
  }

  getSummary(): {
    used_units: number;
    max_units: number;
    percent_of_free_tier: number;
    breakdown: Record<YouTubeOperation, number>;
  } {
    return {
      used_units: this.used,
      max_units: this.maxUnits,
      percent_of_free_tier: Number(((this.used / YOUTUBE_FREE_DAILY_QUOTA) * 100).toFixed(2)),
      breakdown: { ...this.breakdown },
    };
  }
}
