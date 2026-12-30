/**
 * Strict XSS-safe rich-text allowlist sanitizer (FR-NOT-01) and Markdown export helper (FR-AUTH-06).
 * Pure, dependency-free, works in both Node (tests) and browsers.
 */
const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'code',
]);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeRichHtml(input: string): string {
  // Drop script/style/iframe/object/svg/form blocks entirely along with their inner content
  let out = input.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|noscript)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // Drop self-closing dangerous elements
  out = out.replace(/<\s*(script|style|iframe|object|embed|svg|img|link|meta|input|button)[^>]*\/?>/gi, '');

  // Keep only allowlisted tags with safe attributes (href only for <a>, internal or https://)
  out = out.replace(/<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>/g, (_full, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (slash === '/') return `</${tag}>`;
    if (tag === 'a') {
      const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(rawAttrs);
      const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
      const safeHref =
        (href.startsWith('/') && !href.startsWith('//')) || href.startsWith('https://')
          ? href
          : '';
      if (!safeHref) return '<a>';
      const relAttr = safeHref.startsWith('https://') ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(safeHref)}"${relAttr}>`;
    }
    return `<${tag}>`;
  });

  return out;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h2|h3|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Converts exported user data JSON bundle into readable Markdown (FR-AUTH-06).
 */
export function exportBundleToMarkdown(bundle: Record<string, unknown>): string {
  const lines: string[] = [
    '# Christian Society Hub — Personal Data Export',
    '',
    `Exported at: ${String(bundle.exported_at ?? new Date().toISOString())}`,
    '',
  ];

  const notes = (bundle.notes as Array<Record<string, unknown>> | undefined) ?? [];
  lines.push(`## Notebook & Diary (${notes.length})`, '');
  for (const n of notes) {
    lines.push(`### ${String(n.title ?? 'Untitled Note')} (${String(n.template ?? 'free')})`);
    if (n.prayer_status) lines.push(`- Prayer status: **${String(n.prayer_status)}**`);
    lines.push(`- Updated: ${String(n.updated_at ?? '')}`);
    lines.push('');
    const body = n.is_encrypted
      ? '_[End-to-End Encrypted Entry — ciphertext omitted from plaintext Markdown]_'
      : String(n.content_text ?? '');
    lines.push(body, '', '---', '');
  }

  const highlights = (bundle.bible_highlights as Array<Record<string, unknown>> | undefined) ?? [];
  lines.push(`## Bible Highlights (${highlights.length})`, '');
  for (const h of highlights) {
    lines.push(
      `- **${String(h.osis_range ?? '')}** (${String(h.translation_code ?? '')}) — ${String(h.color ?? '')}`
    );
  }
  lines.push('');

  const bookmarks = (bundle.bible_bookmarks as Array<Record<string, unknown>> | undefined) ?? [];
  lines.push(`## Bible Bookmarks (${bookmarks.length})`, '');
  for (const b of bookmarks) {
    lines.push(`- **${String(b.label ?? b.osis_id ?? '')}** (${String(b.translation_code ?? '')})`);
  }

  return lines.join('\n');
}
