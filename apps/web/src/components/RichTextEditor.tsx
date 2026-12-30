import { useRef, useState } from 'react';
import {
  Bold,
  Clock,
  Eye,
  Heading2,
  Heading3,
  Italic,
  Link as LinkIcon,
  List,
  PencilLine,
  Quote,
} from 'lucide-react';
import { escapeHtml, sanitizeRichHtml } from '@christian-hub/shared';

interface RichTextEditorProps {
  id?: string;
  ariaLabel: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  isEncrypted?: boolean;
  onInsertTimestamp?: () => void;
}

/**
 * Accessible XSS-safe rich-text editor (FR-NOT-01).
 * Uses a selection-aware semantic HTML formatting toolbar + Write/Preview toggle
 * backed strictly by allowlisted sanitizeRichHtml(). Disabled preview when encrypted.
 */
export function RichTextEditor({
  id,
  ariaLabel,
  value,
  onChange,
  placeholder,
  rows = 12,
  isEncrypted = false,
  onInsertTimestamp,
}: RichTextEditorProps) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const wrapSelection = (before: string, after: string, fallback = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallback}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const handleInsertLink = () => {
    const url = window.prompt('Enter internal path (/bible/WEB/JHN.3.16) or https:// URL:');
    if (!url) return;
    const trimmed = url.trim();
    const safe =
      (trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('https://');
    if (!safe) return;
    wrapSelection(`<a href="${escapeHtml(trimmed)}">`, '</a>', 'link text');
  };

  const renderedPreviewHtml = (() => {
    if (!value.trim()) return '<p class="text-secondary">Nothing to preview yet.</p>';
    const looksLikeHtml = /<[a-z][^>]*>/i.test(value);
    const source = looksLikeHtml ? value : escapeHtml(value).replace(/\n/g, '<br />');
    return sanitizeRichHtml(source);
  })();

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-canvas">
      <div
        role="toolbar"
        aria-label="Formatting toolbar"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Bold"
            onClick={() => wrapSelection('<strong>', '</strong>', 'bold text')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Italic"
            onClick={() => wrapSelection('<em>', '</em>', 'italic text')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Heading 2"
            onClick={() => wrapSelection('\n<h2>', '</h2>\n', 'Heading')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Heading 3"
            onClick={() => wrapSelection('\n<h3>', '</h3>\n', 'Subheading')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <Heading3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Bullet list item"
            onClick={() => wrapSelection('\n<ul><li>', '</li></ul>\n', 'Point')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Blockquote"
            onClick={() => wrapSelection('\n<blockquote>', '</blockquote>\n', 'Quote')}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={isEncrypted || mode === 'preview'}
            aria-label="Insert link"
            onClick={handleInsertLink}
            className="rounded p-1.5 text-secondary hover:bg-canvas hover:text-primary disabled:opacity-40"
          >
            <LinkIcon className="h-3.5 w-3.5" />
          </button>
          {onInsertTimestamp && (
            <button
              type="button"
              disabled={isEncrypted}
              onClick={onInsertTimestamp}
              className="ml-1 inline-flex items-center gap-1 rounded bg-accent px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
            >
              <Clock className="h-3 w-3" /> + Timestamp
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={mode === 'write'}
            onClick={() => setMode('write')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
              mode === 'write' ? 'bg-accent/15 text-accent' : 'text-secondary hover:bg-canvas'
            }`}
          >
            <PencilLine className="h-3 w-3" /> Write
          </button>
          <button
            type="button"
            disabled={isEncrypted}
            aria-pressed={mode === 'preview'}
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-40 ${
              mode === 'preview' ? 'bg-accent/15 text-accent' : 'text-secondary hover:bg-canvas'
            }`}
          >
            <Eye className="h-3 w-3" /> Preview
          </button>
        </div>
      </div>

      {mode === 'write' || isEncrypted ? (
        <textarea
          ref={textareaRef}
          id={id}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          placeholder={placeholder}
          className="w-full resize-y bg-canvas p-3 text-sm leading-relaxed text-primary focus:outline-none"
        />
      ) : (
        <div
          aria-label={`${ariaLabel} preview`}
          className="prose prose-sm max-w-none p-4 text-sm leading-relaxed text-primary [&_a]:text-accent [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-accent [&_blockquote]:pl-3 [&_blockquote]:italic [&_h2]:mt-3 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-2 [&_h3]:text-base [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5"
          // Safe strictly allowlisted sanitizer output (escapeHtml fallback for plain text)
          dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
        />
      )}
    </div>
  );
}
