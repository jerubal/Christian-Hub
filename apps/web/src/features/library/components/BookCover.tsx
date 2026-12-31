import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { BookSummary } from '@christian-hub/shared';

const THEME_CLASSES: Readonly<Record<NonNullable<BookSummary['cover_theme']>, string>> = {
  midnight: 'from-[#162844] via-[#101c31] to-[#0a1220] border-[#32517d]/50 text-[#e9f2fc]',
  slate: 'from-[#1e2c40] via-[#152030] to-[#0d1522] border-[#3f536e]/50 text-[#eef2f6]',
  forest: 'from-[#16312d] via-[#102420] to-[#0b1815] border-[#2e635a]/50 text-[#e6f4f0]',
  sepia: 'from-[#423222] via-[#2e2217] to-[#1e150e] border-[#75593c]/50 text-[#f5ebdc]',
  burgundy: 'from-[#3d1e2b] via-[#2b141e] to-[#1c0d13] border-[#6e374e]/50 text-[#f7e9ef]',
  steel: 'from-[#1f303e] via-[#16222d] to-[#0d151d] border-[#42627b]/50 text-[#eaf2f8]',
};

/**
 * Portrait 2:3 book cover. Shows real remote cover art when available and falls back
 * seamlessly to a bespoke embossed Evening Fellowship typographic cover offline.
 */
export function BookCover({
  title,
  author,
  publishYear,
  coverUrl,
  theme = 'midnight',
  size = 'md',
  className = '',
}: {
  title: string;
  author: string;
  publishYear?: string | null;
  coverUrl?: string | null;
  theme?: BookSummary['cover_theme'];
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-border bg-elevated shadow-md ${className}`}
      >
        <img
          src={coverUrl}
          alt={`${title} cover`}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const palette = THEME_CLASSES[theme ?? 'midnight'];
  const compact = size === 'sm';
  const monogram = title
    .replace(/^(the|a|an)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || title.slice(0, 2).toUpperCase();

  return (
    <div
      className={`relative flex aspect-[2/3] w-full flex-col justify-between overflow-hidden rounded-xl border bg-gradient-to-br shadow-md ${palette} ${
        size === 'lg' ? 'p-5' : compact ? 'p-2' : 'p-3.5'
      } ${className}`}
    >
      {/* Subtle spine crease */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-black/20" />
      <div className="relative flex items-center justify-between gap-1 pl-1">
        <span className="h-[1px] flex-1 bg-current/25" />
        <BookOpen className={compact ? 'h-3 w-3 opacity-60' : 'h-3.5 w-3.5 opacity-60'} />
        <span className="h-[1px] flex-1 bg-current/25" />
      </div>

      <div className="relative space-y-1 pl-1 text-center">
        {compact ? (
          <p aria-hidden="true" className="font-serif text-sm font-bold tracking-[0.14em] opacity-90">
            {monogram}
          </p>
        ) : (
          <>
            <p
              className={`font-serif font-bold leading-tight tracking-tight ${
                size === 'lg' ? 'text-xl sm:text-2xl' : 'line-clamp-3 text-sm sm:text-base'
              }`}
            >
              {title}
            </p>
            <p className={`opacity-75 ${size === 'lg' ? 'text-xs' : 'line-clamp-1 text-[11px]'}`}>
              {author}
            </p>
          </>
        )}
      </div>

      <div className="relative pl-1 text-center">
        <span className="inline-block h-[1px] w-8 bg-current/25" />
        {!compact && publishYear && (
          <p className="mt-1 text-[10px] tracking-widest opacity-55 tabular-nums">{publishYear}</p>
        )}
      </div>
    </div>
  );
}
