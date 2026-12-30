export function parseIso8601Duration(iso: string): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso.trim());
  if (!match) return 0;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  return days * 86_400 + hours * 3_600 + minutes * 60 + seconds;
}

export function chunkArray<T>(items: readonly T[], size = 50): T[][] {
  if (size <= 0) throw new Error('Chunk size must be positive');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function classifyVideoCategory(
  durationSec: number,
  defaultCategory: string,
  title: string
): 'daily_fresh' | 'worship' | 'preaching' | 'short_clip' {
  if (durationSec > 0 && durationSec <= 90) {
    return 'short_clip';
  }
  const lower = title.toLowerCase();
  if (
    defaultCategory === 'worship' ||
    /\b(worship|hymn|choir|praise|cover|acoustic session)\b/.test(lower)
  ) {
    return 'worship';
  }
  if (defaultCategory === 'preaching' || /\b(sermon|preaching|message|bible study)\b/.test(lower)) {
    return 'preaching';
  }
  return 'daily_fresh';
}
