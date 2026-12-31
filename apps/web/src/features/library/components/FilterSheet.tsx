import type { ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * Reusable filter panel (desktop left rail) and bottom sheet (phone) per SRS §6.1 & §15.2.
 */
export function FilterSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/60 lg:hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filter and sort books"
        className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-border bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-primary"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-base font-bold text-primary">Filter &amp; sort</h3>
          <button
            type="button"
            aria-label="Close filters"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-elevated"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
