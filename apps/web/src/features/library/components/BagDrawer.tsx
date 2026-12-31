import { useRef, useState } from 'react';
import { CreditCard, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  computeBagTotalsByCurrency,
  formatPrice,
  type BagItem,
  type PaymentProviderName,
} from '@christian-hub/shared';
import { useModalA11y } from '../../../lib/useModalA11y';
import { BookCover } from './BookCover';

/**
 * Accessible slide-over shopping bag for paid digital bookstore items.
 * Enforces 1 license per title and creates pending server/local orders — never mocks instant unlock.
 */
export function BagDrawer({
  open,
  items,
  provider,
  onProviderChange,
  onRemove,
  onClear,
  onCheckout,
  onClose,
}: {
  open: boolean;
  items: BagItem[];
  provider: PaymentProviderName;
  onProviderChange: (p: PaymentProviderName) => void;
  onRemove: (bookId: string) => void;
  onClear: () => void;
  onCheckout: () => Promise<void>;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  useModalA11y(open, panelRef, onClose);

  if (!open) return null;

  const totals = computeBagTotalsByCurrency(items);

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Bookstore bag"
        className="flex h-full w-full max-w-md flex-col border-l border-border bg-canvas text-primary shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-accent" />
            <h3 className="text-base font-bold">Reading Bag ({items.length})</h3>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-xs font-medium text-secondary hover:text-danger"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              aria-label="Close bag"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-elevated"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <ShoppingBag className="h-10 w-10 text-secondary/50" />
              <p className="text-sm font-semibold text-primary">Your bag is empty</p>
              <p className="max-w-xs text-xs text-secondary">
                Add paid preview titles from the Bookstore tab to prepare an order.
              </p>
            </div>
          ) : (
            items.map(({ book }) => (
              <div
                key={book.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
              >
                <div className="w-12 shrink-0">
                  <BookCover
                    title={book.title}
                    author={book.author}
                    coverUrl={book.cover_url}
                    theme={book.cover_theme}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-primary">{book.title}</p>
                  <p className="truncate text-xs text-secondary">{book.author}</p>
                  <p className="mt-1 text-xs font-semibold text-warning">
                    {formatPrice(book.price_cents, book.currency)} · 1 digital copy
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${book.title} from bag`}
                  onClick={() => onRemove(book.id)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-4 border-t border-border bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Payment Method
              </legend>
              <div className="grid gap-2">
                {(
                  [
                    ['chapa', 'Chapa (ETB / Telebirr / Local Cards)'],
                    ['stripe', 'Stripe (Global Credit / Debit Cards)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={provider === id}
                    onClick={() => onProviderChange(id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold ${
                      provider === id
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-border bg-canvas text-primary'
                    }`}
                  >
                    <CreditCard className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="space-y-1">
              {totals.map((sub) => (
                <div key={sub.currency} className="flex items-center justify-between text-sm">
                  <span className="text-secondary">
                    Subtotal ({sub.count} {sub.currency})
                  </span>
                  <span className="font-bold text-primary tabular-nums">
                    {formatPrice(sub.total_cents, sub.currency)}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await onCheckout();
                } finally {
                  setSubmitting(false);
                }
              }}
              className="min-h-[46px] w-full rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink disabled:opacity-50"
            >
              {submitting ? 'Creating Order…' : 'Create Pending Order'}
            </button>

            <p className="text-[11px] leading-relaxed text-secondary">
              Preview only: books unlock strictly after verified payment confirmation. Live billing remains disabled until publisher agreements are approved.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
