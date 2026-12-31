import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Receipt } from 'lucide-react';
import { formatPrice, type OrderRecord } from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { loadMyOrders } from '../../../lib/library-store';
import { LibraryEmptyShelf, LibrarySkeleton } from '../components/LibraryStates';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import { STORE_ENABLED } from '../data/library-repository';

/**
 * Orders & digital receipts (`/library/orders`) — SRS §3 & LIB-STO-04.
 */
export function LibraryOrdersPage() {
  const { authUser } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void loadMyOrders(authUser?.id).then((list) => {
      setOrders(list);
      setLoading(false);
    });
  }, [authUser?.id]);

  return (
    <ReadingRoomShell>
    <div className="space-y-5">
      <div>
        <Link to="/library" className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
        </Link>
        <h2 className="text-3xl font-bold tracking-tight text-primary">Orders &amp; receipts</h2>
      </div>

      {!STORE_ENABLED && (
        <p role="status" className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
          The paid bookstore is currently disabled for the free-first release. Any earlier preview orders remain listed below.
        </p>
      )}

      {loading ? (
        <LibrarySkeleton />
      ) : orders.length === 0 ? (
        <LibraryEmptyShelf
          icon={<Receipt className="h-8 w-8" />}
          title="No orders yet"
          description="Receipts for purchased books appear here once the bookstore launches."
        />
      ) : (
        <div className="space-y-2.5">
          {orders.map((ord) => (
            <div
              key={ord.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3.5 text-xs"
            >
              <div>
                <p className="text-sm font-bold text-primary">{ord.book_title}</p>
                <p className="text-secondary">
                  {ord.provider.toUpperCase()} · {ord.created_at.slice(0, 10)} · Receipt {ord.id.slice(0, 8)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-primary tabular-nums">
                  {formatPrice(ord.total_cents, ord.currency)}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    ord.status === 'paid'
                      ? 'bg-answered/15 text-answered'
                      : ord.status === 'refunded'
                        ? 'bg-danger/15 text-danger'
                        : 'bg-warning/15 text-warning'
                  }`}
                >
                  {ord.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
    </ReadingRoomShell>
  );
}
