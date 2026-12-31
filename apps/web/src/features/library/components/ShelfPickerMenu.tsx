import { useRef, useState } from 'react';
import { Bookmark, Check, ChevronDown, Trash2 } from 'lucide-react';
import type { ShelfStatus } from '@christian-hub/shared';

const SHELF_LABELS: Readonly<Record<ShelfStatus, string>> = {
  want_to_read: 'Want to read',
  reading: 'Reading',
  finished: 'Finished',
  purchased: 'Purchased',
};

/**
 * Accessible dropdown allowing readers to move a book between personal shelves (LIB-PER-01).
 */
export function ShelfPickerMenu({
  status,
  onSelect,
  compact = false,
}: {
  status: ShelfStatus | null;
  onSelect: (next: ShelfStatus | null) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-label={status ? `On shelf: ${SHELF_LABELS[status]}. Change shelf` : 'Add to shelf'}
        onClick={() => {
          const rect = btnRef.current?.getBoundingClientRect();
          setOpenUp(Boolean(rect && window.innerHeight - rect.bottom < 250));
          setOpen((v) => !v);
        }}
        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors ${
          status
            ? 'border-accent bg-accent/15 text-accent'
            : 'border-border bg-elevated text-primary hover:border-accent'
        }`}
      >
        <Bookmark className={`h-4 w-4 ${status ? 'fill-current' : ''}`} />
        {!compact && <span>{status ? SHELF_LABELS[status] : 'Add to shelf'}</span>}
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          onMouseLeave={() => setOpen(false)}
          className={`absolute left-0 z-40 min-w-[190px] rounded-2xl border border-border bg-surface p-1.5 text-xs shadow-xl ${
            openUp ? 'bottom-12' : 'top-12'
          }`}
        >
          {(['want_to_read', 'reading', 'finished'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => {
                setOpen(false);
                onSelect(choice);
              }}
              className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-left text-primary hover:bg-elevated"
            >
              <span>{SHELF_LABELS[choice]}</span>
              {status === choice && <Check className="h-4 w-4 text-accent" />}
            </button>
          ))}
          {status && status !== 'purchased' && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSelect(null);
              }}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-danger hover:bg-danger/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove from shelf
            </button>
          )}
        </div>
      )}
    </div>
  );
}
