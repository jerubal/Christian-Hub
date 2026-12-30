import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function Shelf({
  title,
  showAllTo,
  children,
}: {
  title: string;
  showAllTo?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold tracking-tight text-primary">{title}</h3>
        {showAllTo && (
          <Link to={showAllTo} className="text-xs font-semibold text-accent hover:underline">
            Show all
          </Link>
        )}
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">{children}</div>
    </section>
  );
}

export function MediaCard({
  to,
  title,
  subtitle,
  artworkUrl,
  badge,
  onPlayClick,
}: {
  to: string;
  title: string;
  subtitle: string;
  artworkUrl?: string | null;
  badge?: string;
  onPlayClick?: () => void;
}) {
  return (
    <div className="group flex w-44 shrink-0 flex-col rounded-2xl border border-border bg-surface p-3 transition-colors hover:border-accent sm:w-48">
      <Link to={to} className="relative block aspect-square w-full overflow-hidden rounded-xl bg-elevated">
        {artworkUrl ? (
          <img
            src={artworkUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-secondary">
            Audio
          </div>
        )}
        {badge && (
          <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
            {badge}
          </span>
        )}
      </Link>
      <div className="mt-2.5 flex-1 space-y-0.5">
        <Link to={to} className="line-clamp-2 text-sm font-semibold leading-snug text-primary hover:underline">
          {title}
        </Link>
        <p className="line-clamp-1 text-xs text-secondary">{subtitle}</p>
      </div>
      {onPlayClick && (
        <button
          type="button"
          onClick={onPlayClick}
          className="mt-2.5 min-h-[36px] w-full rounded-full border border-border bg-elevated text-xs font-semibold text-primary hover:border-accent"
        >
          Play
        </button>
      )}
    </div>
  );
}
