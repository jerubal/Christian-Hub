export const MAX_PAID_CHAT_QUOTE_CHARS = 500;
export const MAX_PRIVATE_NOTE_QUOTE_CHARS = 1000;
export const MAX_CHAT_MESSAGE_CHARS = 2000;

export function truncateExcerpt(text: string, maxChars: number): {
  text: string;
  truncated: boolean;
} {
  const normalized = text.trim();
  if (normalized.length <= maxChars) {
    return { text: normalized, truncated: false };
  }
  const suffix = '…';
  const sliceLen = Math.max(0, maxChars - suffix.length);
  return {
    text: `${normalized.slice(0, sliceLen).trimEnd()}${suffix}`,
    truncated: true,
  };
}
