import { computeReadingPercent } from '@christian-hub/shared';

/**
 * Accessible gentle reading progress bar (SRS §13.1 & §15.2).
 * Announces page and percentage to screen readers without streak pressure.
 */
export function ProgressBar({
  currentPage,
  totalPages,
  showLabel = true,
  className = '',
}: {
  currentPage: number;
  totalPages: number;
  showLabel?: boolean;
  className?: string;
}) {
  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.max(1, Math.min(safeTotal, currentPage));
  const pct = computeReadingPercent(safePage, safeTotal);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {showLabel && (
        <div className="flex items-center justify-between gap-2 text-xs text-secondary tabular-nums">
          <span>
            Page {safePage} of {safeTotal}
          </span>
          <span className="font-medium text-primary">{pct}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={`Reading progress: page ${safePage} of ${safeTotal}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-full overflow-hidden rounded-full bg-elevated"
      >
        <div
          className="h-full rounded-full bg-accent rr-motion"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
