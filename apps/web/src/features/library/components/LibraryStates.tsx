import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Lock, RefreshCw, Search, WifiOff } from 'lucide-react';

/**
 * All 6 required UI states from Library SRS §6.3:
 * Loading, Empty shelf, No results, Error, Offline, No access.
 */
export function LibrarySkeleton({ variant = 'grid' }: { variant?: 'grid' | 'home' | 'detail' }) {
  if (variant === 'detail') {
    return (
      <div role="status" aria-label="Loading book" className="grid gap-6 sm:grid-cols-[220px,1fr]">
        <div className="aspect-[2/3] animate-pulse rounded-2xl border border-border bg-surface" />
        <div className="space-y-3">
          <div className="h-8 w-2/3 animate-pulse rounded-xl bg-surface" />
          <div className="h-4 w-1/3 animate-pulse rounded-lg bg-surface" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-surface" />
          <div className="h-12 w-40 animate-pulse rounded-full bg-surface" />
        </div>
      </div>
    );
  }
  if (variant === 'home') {
    return (
      <div role="status" aria-label="Loading library" className="space-y-6">
        <div className="h-28 w-full animate-pulse rounded-3xl border border-border bg-surface" />
        <div className="flex gap-3 overflow-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 w-44 shrink-0 animate-pulse rounded-2xl border border-border bg-surface" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div role="status" aria-label="Loading books" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
        <div key={n} className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
      ))}
    </div>
  );
}

export function LibraryEmptyShelf({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-surface px-6 py-12 text-center">
      {icon && <div className="text-secondary/60">{icon}</div>}
      <h3 className="text-base font-bold text-primary">{title}</h3>
      <p className="max-w-sm text-xs leading-relaxed text-secondary">{description}</p>
      {action ?? (
        <Link
          to="/library/search"
          className="mt-1 inline-flex min-h-[44px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
        >
          Browse books
        </Link>
      )}
    </div>
  );
}

export function LibraryNoResults({
  query,
  onClear,
}: {
  query: string;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-surface px-6 py-12 text-center">
      <Search className="h-8 w-8 text-secondary/60" />
      <h3 className="text-base font-bold text-primary">
        {query ? `No books found for “${query}”` : 'No books match your filters'}
      </h3>
      <p className="max-w-sm text-xs text-secondary">
        Try a shorter title, check spelling, or clear active filters to see the full catalog.
      </p>
      <button
        type="button"
        onClick={onClear}
        className="mt-1 min-h-[44px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
      >
        Clear filters
      </button>
    </div>
  );
}

export function LibraryErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger"
    >
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-danger/40 px-4 font-semibold hover:bg-danger/10"
      >
        <RefreshCw className="h-3.5 w-3.5" /> Retry
      </button>
    </div>
  );
}

export function LibraryOfflineBanner() {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-xs text-warning"
    >
      <span className="flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>You&apos;re offline. Downloaded books remain ready to read.</span>
      </span>
      <Link to="/library/shelves?tab=downloads" className="font-semibold underline">
        View downloads
      </Link>
    </div>
  );
}

export function LibraryNoAccessState({
  title,
  reason,
  onPreview,
}: {
  title: string;
  reason: string;
  onPreview?: () => void;
}) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-surface px-6 py-12 text-center">
      <Lock className="h-8 w-8 text-warning" />
      <h2 className="text-lg font-bold text-primary">{title}</h2>
      <p className="max-w-sm text-xs leading-relaxed text-secondary">{reason}</p>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <Link
          to="/auth"
          className="inline-flex min-h-[44px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
        >
          Sign in
        </Link>
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="min-h-[44px] rounded-full border border-border bg-elevated px-5 text-xs font-semibold text-primary hover:border-accent"
          >
            Read sample preview
          </button>
        )}
      </div>
    </section>
  );
}
