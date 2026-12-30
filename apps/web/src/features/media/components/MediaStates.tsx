import { AlertCircle, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';

export function MediaSkeleton() {
  return (
    <div role="status" aria-label="Loading media" className="space-y-6">
      <div className="h-8 w-48 animate-pulse rounded-xl bg-surface" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl border border-border bg-surface" />
        ))}
      </div>
      <div className="flex gap-4 overflow-hidden">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-56 w-44 shrink-0 animate-pulse rounded-2xl border border-border bg-surface" />
        ))}
      </div>
    </div>
  );
}

export function MediaEmpty({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-6 py-10 text-center">
      {icon && <div className="text-accent">{icon}</div>}
      <h3 className="text-base font-semibold text-primary">{title}</h3>
      <p className="max-w-sm text-xs leading-relaxed text-secondary">{description}</p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function MediaError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger"
    >
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-danger/40 px-3 font-semibold hover:bg-danger/10"
      >
        <RefreshCw className="h-3.5 w-3.5" /> Retry
      </button>
    </div>
  );
}

export function MediaOfflineNotice() {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-xs text-warning"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Offline mode — downloaded tracks remain playable in Your Library.</span>
    </div>
  );
}
